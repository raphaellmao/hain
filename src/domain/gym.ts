/**
 * Trainingstagebuch: Übungen mit Sätzen (Gewicht × Wiederholungen). Verglichen
 * wird immer mit dem letzten Training derselben Übung – Satz für Satz – und mit
 * den Bestwerten. Das „geschätzte Maximum“ (1RM) nach Epley macht Sätze mit
 * verschiedenen Gewichten vergleichbar: Gewicht × (1 + Wiederholungen / 30).
 */
import type { DateStr } from './dates'
import type { WorkoutSet } from './types'

export const EXERCISE_NAME_MAX = 60
export const EXERCISE_NOTE_MAX = 200
/** Pause zwischen Sätzen: Standard und Grenzen in Sekunden */
export const REST_DEFAULT = 90
export const REST_MIN = 15
export const REST_MAX = 600
export const MAX_WEIGHT = 1000
export const MAX_REPS = 999
export const WEIGHT_STEP = 2.5

/** Für den Start: gängige Übungen zum Antippen */
export const EXERCISE_PRESETS: { name: string; bodyweight?: boolean }[] = [
  { name: 'Bankdrücken' },
  { name: 'Kniebeugen' },
  { name: 'Kreuzheben' },
  { name: 'Schulterdrücken' },
  { name: 'Langhantelrudern' },
  { name: 'Latzug' },
  { name: 'Klimmzüge', bodyweight: true },
  { name: 'Dips', bodyweight: true },
  { name: 'Schrägbankdrücken' },
  { name: 'Beinpresse' },
  { name: 'Rumänisches Kreuzheben' },
  { name: 'Bizepscurls' },
  { name: 'Trizepsdrücken' },
  { name: 'Seitheben' },
  { name: 'Ausfallschritte' },
  { name: 'Wadenheben' },
  { name: 'Butterfly' },
  { name: 'Hammercurls' },
  { name: 'French Press' },
  { name: 'Face Pulls' },
  { name: 'Reverse Flys' },
  { name: 'Beinstrecker' },
  { name: 'Beinbeuger' },
  { name: 'Crunches', bodyweight: true },
]

/** Geschätztes Maximum für eine Wiederholung (Epley) */
export const e1rm = (weight: number, reps: number) => (reps <= 1 ? weight : weight * (1 + reps / 30))

/**
 * Wert eines Satzes für Bestwerte: geschätztes Maximum, bei Gleichstand zählen
 * mehr Wiederholungen – so gibt es auch ohne Zusatzgewicht (Klimmzüge) Rekorde.
 */
export const scoreOf = (s: Pick<WorkoutSet, 'weight' | 'reps'>) => e1rm(s.weight, s.reps) + s.reps / 1000

export const volumeOf = (sets: Pick<WorkoutSet, 'weight' | 'reps'>[]) => sets.reduce((v, s) => v + s.weight * s.reps, 0)

const byTime = (a: WorkoutSet, b: WorkoutSet) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)

export interface Session {
  date: DateStr
  sets: WorkoutSet[]
}

/** Trainings einer Übung, neuestes zuerst; Sätze darin in Reihenfolge */
export function sessionsOf(sets: WorkoutSet[], exerciseId: string): Session[] {
  const by = new Map<DateStr, WorkoutSet[]>()
  for (const s of sets) {
    if (s.exerciseId !== exerciseId || s.deleted) continue
    by.set(s.date, [...(by.get(s.date) ?? []), s])
  }
  return [...by.entries()].map(([date, list]) => ({ date, sets: list.sort(byTime) })).sort((a, b) => b.date.localeCompare(a.date))
}

/** Das letzte Training dieser Übung vor `day` */
export function previousSession(sessions: Session[], day: DateStr): Session | null {
  return sessions.find((s) => s.date < day) ?? null
}

/** Bester Satz (nach geschätztem Maximum, bei Gleichstand das höhere Gewicht) */
export function bestSet<T extends Pick<WorkoutSet, 'weight' | 'reps'>>(sets: T[]): T | null {
  let best: T | null = null
  for (const s of sets) {
    if (!best) best = s
    else {
      const d = scoreOf(s) - scoreOf(best)
      if (d > 1e-9 || (Math.abs(d) <= 1e-9 && s.weight > best.weight)) best = s
    }
  }
  return best
}

export interface SetDelta {
  weight: number
  reps: number
}

/** Unterschied zum Vergleichssatz; ohne Vergleich null */
export function deltaTo(cur: Pick<WorkoutSet, 'weight' | 'reps'>, prev: Pick<WorkoutSet, 'weight' | 'reps'> | undefined): SetDelta | null {
  if (!prev) return null
  return { weight: round(cur.weight - prev.weight), reps: cur.reps - prev.reps }
}

/**
 * Womit Satz Nr. `index` verglichen wird: mit demselben Satz des letzten
 * Trainings – gab es damals weniger Sätze, mit dem letzten davon.
 */
export const compareTarget = (prev: Session | null, index: number) => (prev ? (prev.sets[index] ?? prev.sets.at(-1)) : undefined)

export interface SessionCompare {
  volume: number
  prevVolume: number | null
  best: number
  prevBest: number | null
  /** Wiederholungen insgesamt und im besten Satz (für Körpergewicht) */
  reps: number
  prevReps: number | null
  maxReps: number
  prevMaxReps: number | null
  /**
   * Summen (Volumen, Wdh gesamt) laufen während des Trainings gegen gleich viele
   * Sätze vom letzten Mal – sonst stünde nach dem ersten Satz immer ein dickes Minus.
   * Zahl der verglichenen Sätze, oder null, wenn das ganze letzte Training zählt.
   */
  partial: number | null
}

/** Training gegen das letzte: Volumen und bester Satz */
export function compareSessions(cur: WorkoutSet[], prev: Session | null): SessionCompare {
  const b = bestSet(cur)
  const pb = prev ? bestSet(prev.sets) : null
  const partial = prev && cur.length < prev.sets.length ? cur.length : null
  const base = prev ? (partial !== null ? prev.sets.slice(0, partial) : prev.sets) : null
  return {
    volume: volumeOf(cur),
    prevVolume: base ? volumeOf(base) : null,
    best: b ? e1rm(b.weight, b.reps) : 0,
    prevBest: pb ? e1rm(pb.weight, pb.reps) : null,
    reps: cur.reduce((n, s) => n + s.reps, 0),
    prevReps: base ? base.reduce((n, s) => n + s.reps, 0) : null,
    maxReps: Math.max(0, ...cur.map((s) => s.reps)),
    prevMaxReps: prev ? Math.max(0, ...prev.sets.map((s) => s.reps)) : null,
    partial,
  }
}

export interface Records {
  /** meiste Wiederholungen in einem Satz (für Übungen mit Körpergewicht) */
  maxReps: { reps: number; date: DateStr } | null
  maxWeight: { weight: number; reps: number; date: DateStr } | null
  bestE1rm: { value: number; weight: number; reps: number; date: DateStr } | null
  maxVolume: { value: number; date: DateStr } | null
  sessions: number
}

export function recordsOf(sessions: Session[]): Records {
  const r: Records = { maxReps: null, maxWeight: null, bestE1rm: null, maxVolume: null, sessions: sessions.length }
  for (const { date, sets } of sessions) {
    for (const s of sets) {
      if (!r.maxReps || s.reps > r.maxReps.reps) r.maxReps = { reps: s.reps, date }
      if (!r.maxWeight || s.weight > r.maxWeight.weight || (s.weight === r.maxWeight.weight && s.reps > r.maxWeight.reps)) r.maxWeight = { weight: s.weight, reps: s.reps, date }
      const v = e1rm(s.weight, s.reps)
      if (!r.bestE1rm || scoreOf(s) > scoreOf(r.bestE1rm) + 1e-9) r.bestE1rm = { value: v, weight: s.weight, reps: s.reps, date }
    }
    const vol = volumeOf(sets)
    if (!r.maxVolume || vol > r.maxVolume.value) r.maxVolume = { value: vol, date }
  }
  return r
}

/**
 * Ist dieser Satz ein neuer Bestwert? Nur, wenn es vorher schon Trainings gab –
 * das allererste Training ist kein Rekord, sondern der Anfang.
 */
export function isRecord(set: WorkoutSet, sessions: Session[]): boolean {
  const earlier: WorkoutSet[] = []
  for (const s of sessions) {
    for (const x of s.sets) {
      if (x.id === set.id) continue
      if (s.date < set.date || (s.date === set.date && x.createdAt < set.createdAt)) earlier.push(x)
    }
  }
  if (!sessions.some((s) => s.date < set.date)) return false
  const best = bestSet(earlier)
  return !!best && scoreOf(set) > scoreOf(best) + 1e-9
}

/** Anzahl der Rekordsätze insgesamt (für Erfolge) */
export function countRecords(sets: WorkoutSet[]): number {
  const ids = new Set(sets.filter((s) => !s.deleted).map((s) => s.exerciseId))
  let n = 0
  for (const id of ids) {
    const sessions = sessionsOf(sets, id)
    let best = 0
    // vom ältesten zum neuesten
    for (let i = sessions.length - 1; i >= 0; i--) {
      for (const s of sessions[i].sets) {
        const v = scoreOf(s)
        if (i < sessions.length - 1 && v > best + 1e-9) n++
        best = Math.max(best, v)
      }
    }
  }
  return n
}

/** Tage mit mindestens einem Satz */
export const trainingDays = (sets: WorkoutSet[]) => new Set(sets.filter((s) => !s.deleted).map((s) => s.date))

export interface Progression {
  /** mehr Gewicht · eine Wiederholung mehr (ohne Zusatzgewicht) · Gewicht halten, bis alle Sätze sitzen */
  kind: 'gewicht' | 'wdh' | 'halten'
  weight: number
  reps: number
  /** kurzer Hinweis für die Karte */
  text: string
}

/** Übliche Hantelscheiben (kg) und Langhantelstange */
export const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25]
export const BAR_KG = 20

/**
 * Scheibenrechner: welche Scheiben pro Seite auf die Stange müssen (größte zuerst).
 * `rest` > 0, wenn sich das Gewicht mit den Scheiben nicht genau laden lässt.
 * null, wenn das Gewicht leichter als die Stange ist.
 */
export function platesFor(total: number, bar = BAR_KG, plates = PLATES): { perSide: number[]; rest: number } | null {
  if (!(total >= bar)) return null
  let side = Math.round(((total - bar) / 2) * 1000) / 1000
  const perSide: number[] = []
  for (const p of plates) {
    while (side >= p - 1e-9) {
      perSide.push(p)
      side = Math.round((side - p) * 1000) / 1000
    }
  }
  return { perSide, rest: Math.round(side * 2 * 100) / 100 }
}

/** Sinnvoller Gewichtssprung: Kurzhanteln unter 20 kg gibt es meist in 2-kg-Schritten, Scheiben in 2,5 */
export const progressionStep = (weight: number) => (weight < 20 ? 2 : WEIGHT_STEP)

/**
 * Doppelte Progression, ganz schlicht: Hat beim letzten Training jeder Satz mit dem
 * Arbeitsgewicht (dem höchsten) die Wiederholungen des ersten davon erreicht, ist
 * heute mehr Gewicht dran – ohne Zusatzgewicht eine Wiederholung mehr. Sonst:
 * Gewicht halten, bis alle Sätze sitzen.
 */
export function progressionFor(prev: Session | null, bodyweight = false): Progression | null {
  if (!prev || prev.sets.length === 0) return null
  const top = Math.max(...prev.sets.map((s) => s.weight))
  const work = prev.sets.filter((s) => s.weight === top)
  const target = work[0].reps
  // Kurz halten: Die Sätze vom letzten Mal stehen auf der Karte direkt darüber
  const done = work.length > 1 ? 'Alle Sätze geschafft' : 'Geschafft'
  if (work.every((s) => s.reps >= target)) {
    if (bodyweight && top === 0) {
      return { kind: 'wdh', weight: 0, reps: target + 1, text: `${done} – heute ${target + 1} Wdh` }
    }
    const next = round(top + progressionStep(top))
    return { kind: 'gewicht', weight: next, reps: target, text: `${done} – heute ${formatNum(next)} kg × ${target}` }
  }
  const load = bodyweight && top === 0 ? 'Körpergewicht' : `${formatNum(top)} kg`
  return {
    kind: 'halten',
    weight: top,
    reps: target,
    text: `Bleib bei ${load} – Ziel: ${work.length} × ${target} Wdh`,
  }
}

/** Vorschlag für den nächsten Satz: wie der letzte heute, sonst nach der Progression vom letzten Mal */
export function suggestSet(today: WorkoutSet[], prev: Session | null, bodyweight = false): { weight: number; reps: number } {
  const last = today.at(-1)
  if (last) return { weight: last.weight, reps: last.reps }
  const p = progressionFor(prev, bodyweight)
  if (p) return { weight: p.weight, reps: p.reps }
  return { weight: bodyweight ? 0 : 20, reps: 10 }
}

const round = (v: number) => Math.round(v * 100) / 100

const fmt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 })
export const formatNum = (v: number) => fmt.format(round(v))

/** „82,5 kg“ – bei Körpergewicht „KG“ bzw. „KG + 10 kg“ */
export function formatWeight(weight: number, bodyweight = false): string {
  if (bodyweight) return weight > 0 ? `KG + ${formatNum(weight)} kg` : 'KG'
  return `${formatNum(weight)} kg`
}

/** „80 × 8“ bzw. „KG × 12“ */
export const formatSet = (s: Pick<WorkoutSet, 'weight' | 'reps'>, bodyweight = false) =>
  `${bodyweight ? (s.weight > 0 ? `+${formatNum(s.weight)}` : 'KG') : formatNum(s.weight)} × ${s.reps}`

/** „82,5“ oder „82.5“ → 82.5; leer oder Unsinn → null */
export function parseWeight(text: string): number | null {
  const t = text.trim().replace(',', '.')
  if (!/^\d{0,4}(\.\d{0,3})?$/.test(t) || t === '' || t === '.') return null
  const v = Number(t)
  return Number.isFinite(v) && v >= 0 && v <= MAX_WEIGHT ? round(v) : null
}

/** „+2,5 kg“, „−1 Wdh“ */
export const signed = (v: number, unit: string) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${formatNum(Math.abs(v))}${unit ? ` ${unit}` : ''}`

/** Prozentuale Veränderung, gerundet */
export const percentChange = (cur: number, prev: number) => (prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null)
