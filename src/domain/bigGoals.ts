/**
 * Große Ziele: ein Plan aus Etappen, jede mit kleinen Aufträgen. Den Plan
 * erarbeitet man mit Claude in der Claude-App – Hain baut die Anfrage und liest
 * die Antwort im „Hain-Format“ wieder ein (ohne Server, ohne Schlüssel):
 *
 *   HAIN-PLAN
 *   ## Grundlagen schaffen | bis 2027-01-31
 *   - Laufschuhe kaufen
 *   - [x] Erledigtes bleibt beim Überarbeiten so markiert
 */
import { addDays, diffDays, toDateStr, type DateStr } from './dates'
import type { BigGoal, GoalTask, Milestone } from './types'

export const GOAL_TITLE_MAX = 120
export const GOAL_TEXT_MAX = 600
export const TASK_TITLE_MAX = 140
export const MAX_MILESTONES = 12
export const MAX_TASKS_PER_MILESTONE = 40
export const PLAN_MARKER = 'HAIN-PLAN'
/** Höchstlänge einer eingefügten Antwort (ein echter Plan hat wenige Tausend Zeichen) */
export const PLAN_TEXT_MAX = 30_000

export const GOAL_EMOJIS = ['🎯', '🏔️', '🏃', '💪', '📚', '🎓', '💼', '💶', '🏠', '✈️', '🎸', '🧠', '🥗', '🗣️', '💻', '❤️']

/** Anzahl erledigter und aller Aufträge */
export function goalProgress(g: Pick<BigGoal, 'milestones'>): { done: number; total: number; share: number } {
  let done = 0
  let total = 0
  for (const m of g.milestones) {
    for (const t of m.tasks) {
      total++
      if (t.done) done++
    }
  }
  return { done, total, share: total ? done / total : 0 }
}

export const milestoneDone = (m: Milestone) => m.tasks.length > 0 && m.tasks.every((t) => t.done)

/** Der nächste offene Auftrag – in Planreihenfolge */
export function nextTask(g: Pick<BigGoal, 'milestones'>): { milestone: Milestone; task: GoalTask } | null {
  for (const milestone of g.milestones) {
    const task = milestone.tasks.find((t) => !t.done)
    if (task) return { milestone, task }
  }
  return null
}

/** Aufträge, die zwischen `from` und `to` (einschließlich, Ortszeit) abgehakt wurden */
export function tasksDoneIn(goals: BigGoal[], from: DateStr, to: DateStr): { goal: BigGoal; task: GoalTask }[] {
  const out: { goal: BigGoal; task: GoalTask }[] = []
  for (const goal of goals) {
    for (const m of goal.milestones) {
      for (const task of m.tasks) {
        if (!task.done || task.doneAt === undefined) continue
        const d = toDateStr(new Date(task.doneAt))
        if (d >= from && d <= to) out.push({ goal, task })
      }
    }
  }
  return out.sort((a, b) => (a.task.doneAt ?? 0) - (b.task.doneAt ?? 0))
}

/** „noch 3 Wochen“, „morgen“, „seit 2 Tagen vorbei“ */
export function deadlineLabel(deadline: DateStr, today: DateStr): string {
  const d = diffDays(today, deadline)
  if (d === 0) return 'heute'
  if (d === 1) return 'morgen'
  if (d < 0) return d === -1 ? 'seit gestern vorbei' : `seit ${-d} Tagen vorbei`
  if (d < 14) return `noch ${d} Tage`
  if (d < 63) return `noch ${Math.round(d / 7)} Wochen`
  const months = Math.round(d / 30.44)
  if (months < 24) return `noch ${months} Monate`
  return `noch ${Math.round(d / 365.25)} Jahre`
}

// ── Einlesen ────────────────────────────────────────────────────────────────

export interface ParsedTask {
  title: string
  done: boolean
}
export interface ParsedMilestone {
  title: string
  due?: DateStr
  tasks: ParsedTask[]
}

const clean = (s: string) =>
  s
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** '2027-01-31', '31.01.2027' oder '31.1.27' → 'JJJJ-MM-TT' */
export function parseDate(text: string): DateStr | undefined {
  let m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text)
  let y: number, mo: number, d: number
  if (m) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  else {
    m = /(\d{1,2})\.(\d{1,2})\.(\d{2,4})/.exec(text)
    if (!m) return undefined
    ;[d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
    if (y < 100) y += 2000
  }
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2200) return undefined
  const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  // 31.02. o. Ä. gibt es nicht
  return addDays(iso, 0) === iso ? iso : undefined
}

/** Kopfzeile einer Etappe: Titel und „bis …“ trennen */
function parseHeading(text: string): ParsedMilestone {
  let title = text
  let due: DateStr | undefined
  const bis = /[|(–—-]?\s*\(?\s*(?:bis|fällig|zieldatum|deadline)\b[:\s]*([^)]*)\)?\s*$/i.exec(title)
  if (bis) {
    due = parseDate(bis[1])
    if (due) title = title.slice(0, bis.index)
  }
  if (!due) {
    const pipe = title.split('|')
    if (pipe.length > 1) {
      const d = parseDate(pipe.at(-1)!)
      if (d) {
        due = d
        title = pipe.slice(0, -1).join('|')
      }
    }
  }
  title = clean(title.replace(/[|:–—-]+\s*$/, '')).replace(/^etappe\s*\d*\s*[:.–—-]\s*/i, '')
  return { title: title.slice(0, TASK_TITLE_MAX) || 'Etappe', ...(due ? { due } : {}), tasks: [] }
}

/**
 * Plan im Hain-Format lesen. Großzügig: Markdown-Fettdruck, Codeblöcke,
 * Nummerierungen und Einleitungssätze stören nicht. Gibt null zurück, wenn
 * kein einziger Auftrag darin steht.
 */
export function parsePlan(text: string): ParsedMilestone[] | null {
  // Ein Plan ist nie so lang – Riesentext (versehentlich eingefügt) nicht zeilenweise durchsuchen;
  // überlange Zeilen kürzen, bevor die Suchmuster darüberlaufen
  let lines = text
    .slice(0, PLAN_TEXT_MAX)
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.slice(0, 400))
  // Steht der Marker drin, zählt nur, was danach kommt (die Einleitung davor nicht)
  const marker = lines.findIndex((l) => l.includes(PLAN_MARKER))
  if (marker >= 0) lines = lines.slice(marker + 1)

  const milestones: ParsedMilestone[] = []
  let current: ParsedMilestone | null = null
  for (const raw of lines) {
    const line = raw.trim()
    if (!line || line.startsWith('```')) continue
    const heading = /^(?:#{1,6}\s+|etappe\b\s*\d*\s*[:.–—-]?\s*)(.+)$/i.exec(line)
    if (heading && !/^[-*•]/.test(line)) {
      if (milestones.length >= MAX_MILESTONES) break
      current = parseHeading(line.replace(/^#{1,6}\s+/, ''))
      milestones.push(current)
      continue
    }
    const task = /^(?:[-*•+]|\d{1,2}[.)])\s+(?:\[( |x|X|✓)\]\s*)?(.+)$/.exec(line)
    if (!task) continue
    const title = clean(task[2]).slice(0, TASK_TITLE_MAX)
    if (!title) continue
    if (!current) {
      current = { title: 'Aufträge', tasks: [] }
      milestones.push(current)
    }
    if (current.tasks.length < MAX_TASKS_PER_MILESTONE) current.tasks.push({ title, done: !!task[1] && task[1] !== ' ' })
  }
  const kept = milestones.filter((m) => m.tasks.length > 0)
  return kept.length ? kept : null
}

/** Plan als Text im Hain-Format (zum Überarbeiten und zum Bearbeiten von Hand) */
export function planToText(milestones: Milestone[] | ParsedMilestone[]): string {
  const out = [PLAN_MARKER]
  for (const m of milestones) {
    out.push(`## ${m.title}${m.due ? ` | bis ${m.due}` : ''}`)
    for (const t of m.tasks) out.push(`- ${t.done ? '[x] ' : ''}${t.title}`)
  }
  return out.join('\n')
}

const norm = (s: string) => s.toLocaleLowerCase('de').replace(/[^\p{L}\p{N}]+/gu, '')

/**
 * Eingelesenen Plan übernehmen. Aufträge, die es schon gab (gleicher Text),
 * behalten Kennung, Erledigt-Zeit und ihr To-do – so überlebt der Fortschritt
 * ein Überarbeiten mit Claude.
 */
export function toMilestones(parsed: ParsedMilestone[], existing: Milestone[], newId: () => string, now = Date.now()): Milestone[] {
  const old = new Map<string, GoalTask>()
  for (const m of existing) for (const t of m.tasks) if (!old.has(norm(t.title))) old.set(norm(t.title), t)
  const oldMs = new Map(existing.map((m) => [norm(m.title), m.id]))
  const used = new Set<string>()
  return parsed.map((m) => ({
    id: oldMs.get(norm(m.title)) ?? newId(),
    title: m.title,
    ...(m.due ? { due: m.due } : {}),
    tasks: m.tasks.map((t) => {
      const prev = old.get(norm(t.title))
      if (prev && !used.has(prev.id)) {
        used.add(prev.id)
        const done = t.done || prev.done
        return { ...prev, title: t.title, done, ...(done ? { doneAt: prev.doneAt ?? now } : { doneAt: undefined }) }
      }
      return { id: newId(), title: t.title, done: t.done, ...(t.done ? { doneAt: now } : {}) }
    }),
  }))
}

// ── Anfrage an Claude ───────────────────────────────────────────────────────

const fmtDate = (d: DateStr) => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.${d.slice(0, 4)}`

const FORMAT_HELP = `${PLAN_MARKER}
## Name der Etappe | bis JJJJ-MM-TT
- Auftrag
- Auftrag
## Name der nächsten Etappe | bis JJJJ-MM-TT
- Auftrag`

/**
 * Text für Claude. `revise`: Der bestehende Plan samt Fortschritt geht mit und
 * soll überarbeitet statt neu erfunden werden.
 */
export function buildPlanPrompt(goal: Pick<BigGoal, 'title' | 'why' | 'deadline' | 'context' | 'timePerWeek' | 'milestones'>, today: DateStr, revise = false): string {
  const facts = [
    `Ziel: ${goal.title}`,
    goal.why && `Warum es mir wichtig ist: ${goal.why}`,
    goal.deadline ? `Bis wann: ${fmtDate(goal.deadline)}` : 'Bis wann: noch offen – schlag mir einen realistischen Zeitraum vor',
    `Heute ist der ${fmtDate(today)}.`,
    goal.context && `Wo ich gerade stehe: ${goal.context}`,
    goal.timePerWeek && `Zeit pro Woche: ${goal.timePerWeek}`,
  ].filter(Boolean)

  if (revise) {
    const p = goalProgress(goal)
    return [
      'Ich arbeite mit der App „Hain“ an einem großen Ziel und möchte meinen Plan mit dir überarbeiten.',
      '',
      ...facts,
      `Fortschritt: ${p.done} von ${p.total} Aufträgen erledigt.`,
      '',
      'Mein aktueller Plan ([x] = erledigt):',
      '```',
      planToText(goal.milestones),
      '```',
      '',
      'So gehen wir vor:',
      '1. Frag mich zuerst kurz, wie es läuft, was gut klappt und wo es hakt (höchstens 4 Fragen, gern alle auf einmal).',
      '2. Passe den Plan dann an: Erledigte Aufträge bleiben wörtlich mit [x] stehen. Offene darfst du umformulieren, kleiner schneiden, streichen oder ergänzen, Etappen und Termine anpassen.',
      '3. Jeder Auftrag ist klein und konkret: in einer Sitzung (höchstens etwa 2 Stunden) erledigt, beginnt mit einem Verb.',
      '4. Gib den fertigen Plan am Ende genau in diesem Format in einem Codeblock aus, damit ich ihn in Hain einfügen kann:',
      '',
      FORMAT_HELP,
    ].join('\n')
  }

  return [
    'Ich nutze die App „Hain“ und möchte mit dir einen Plan für ein großes Ziel erarbeiten.',
    '',
    ...facts,
    '',
    'So gehen wir vor:',
    '1. Stell mir zuerst die Rückfragen, die du für einen wirklich passenden Plan brauchst (höchstens 5, gern alle auf einmal). Ist schon alles klar, plane direkt.',
    '2. Teile das Ziel dann in 3–6 Etappen mit Zieldatum. Jede Etappe hat 3–8 kleine, konkrete Aufträge, die in einer Sitzung (höchstens etwa 2 Stunden) erledigt werden können und mit einem Verb beginnen.',
    '3. Gib den fertigen Plan am Ende genau in diesem Format in einem Codeblock aus, damit ich ihn in Hain einfügen kann:',
    '',
    FORMAT_HELP,
  ].join('\n')
}
