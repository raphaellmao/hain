import { describe, expect, it } from 'vitest'
import { buildPlanPrompt, deadlineLabel, goalProgress, nextTask, parseDate, parsePlan, planToText, tasksDoneIn, toMilestones } from './bigGoals'
import type { Milestone } from './types'

const CLAUDE_ANSWER = `Super, danke für die Antworten! Hier ist dein Plan:

\`\`\`
HAIN-PLAN
## Grundlagen schaffen | bis 2027-01-31
- Laufschuhe im Fachgeschäft anpassen lassen
- **3×** pro Woche 30 Minuten locker laufen
- Trainingsplan für 10 km ausdrucken
## Umfang steigern | bis 2027-03-15
- Langen Lauf auf 8 km steigern
- [x] Lauftreff ausprobieren
\`\`\`

Viel Erfolg!`

describe('parsePlan', () => {
  it('liest Etappen, Termine und Aufträge aus einer Claude-Antwort', () => {
    const plan = parsePlan(CLAUDE_ANSWER)!
    expect(plan).toHaveLength(2)
    expect(plan[0]).toMatchObject({ title: 'Grundlagen schaffen', due: '2027-01-31' })
    expect(plan[0].tasks.map((t) => t.title)).toEqual(['Laufschuhe im Fachgeschäft anpassen lassen', '3× pro Woche 30 Minuten locker laufen', 'Trainingsplan für 10 km ausdrucken'])
    expect(plan[1].tasks[1]).toEqual({ title: 'Lauftreff ausprobieren', done: true })
  })

  it('verkraftet andere Schreibweisen', () => {
    const plan = parsePlan(`Etappe 1: Basis (bis 31.1.27)
1. Schuhe kaufen
2) Plan machen
### Etappe 2 – Aufbau
* Länger laufen
• Wettkampf anmelden`)!
    expect(plan.map((m) => m.title)).toEqual(['Basis', 'Aufbau'])
    expect(plan[0].due).toBe('2027-01-31')
    expect(plan[1].due).toBeUndefined()
    expect(plan[1].tasks).toHaveLength(2)
  })

  it('Aufträge ohne Etappe landen in „Aufträge“', () => {
    expect(parsePlan('- Eins\n- Zwei')).toEqual([{ title: 'Aufträge', tasks: [{ title: 'Eins', done: false }, { title: 'Zwei', done: false }] }])
  })

  it('ohne Aufträge kein Plan; leere Etappen fallen weg', () => {
    expect(parsePlan('Erzähl mir mehr über dein Ziel.')).toBeNull()
    expect(parsePlan('HAIN-PLAN\n## Leer\n## Voll\n- A')).toEqual([{ title: 'Voll', tasks: [{ title: 'A', done: false }] }])
  })

  it('Text vor dem Marker zählt nicht (Rückfragen mit Spiegelstrichen)', () => {
    const plan = parsePlan('Vorher:\n- Wie fit bist du?\nHAIN-PLAN\n## A\n- Los')!
    expect(plan[0].tasks.map((t) => t.title)).toEqual(['Los'])
  })

  it('übersteht den eigenen Export (planToText)', () => {
    const plan = parsePlan(CLAUDE_ANSWER)!
    expect(parsePlan(planToText(plan))).toEqual(plan)
  })
})

describe('parseDate', () => {
  it('ISO und deutsch, Unsinn nicht', () => {
    expect(parseDate('2027-02-28')).toBe('2027-02-28')
    expect(parseDate('5.3.2027')).toBe('2027-03-05')
    expect(parseDate('31.02.2027')).toBeUndefined()
    expect(parseDate('irgendwann')).toBeUndefined()
  })
})

describe('toMilestones', () => {
  let n = 0
  const id = () => `n${++n}`
  const existing: Milestone[] = [
    { id: 'm1', title: 'Grundlagen schaffen', tasks: [{ id: 't1', title: 'Laufschuhe im Fachgeschäft anpassen lassen', done: true, doneAt: 5, todoId: 'todo1' }] },
  ]
  it('Fortschritt und To-do gleicher Aufträge bleiben beim Überarbeiten', () => {
    const ms = toMilestones(parsePlan(CLAUDE_ANSWER)!, existing, id, 99)
    expect(ms[0].id).toBe('m1')
    expect(ms[0].tasks[0]).toMatchObject({ id: 't1', done: true, doneAt: 5, todoId: 'todo1' })
    expect(ms[0].tasks[1].done).toBe(false)
    expect(ms[1].tasks[1]).toMatchObject({ done: true, doneAt: 99 })
  })
})

describe('Fortschritt', () => {
  const goal = {
    milestones: [
      { id: 'a', title: 'A', tasks: [{ id: '1', title: 'x', done: true }, { id: '2', title: 'y', done: true }] },
      { id: 'b', title: 'B', tasks: [{ id: '3', title: 'z', done: false }] },
    ],
  }
  it('zählt Aufträge und findet den nächsten', () => {
    expect(goalProgress(goal)).toEqual({ done: 2, total: 3, share: 2 / 3 })
    expect(nextTask(goal)?.task.id).toBe('3')
    expect(nextTask({ milestones: [] })).toBeNull()
  })
  it('Frist in Worten', () => {
    expect(deadlineLabel('2026-12-05', '2026-12-05')).toBe('heute')
    expect(deadlineLabel('2026-12-15', '2026-12-05')).toBe('noch 10 Tage')
    expect(deadlineLabel('2027-01-16', '2026-12-05')).toBe('noch 6 Wochen')
    expect(deadlineLabel('2027-06-05', '2026-12-05')).toBe('noch 6 Monate')
    expect(deadlineLabel('2026-12-01', '2026-12-05')).toBe('seit 4 Tagen vorbei')
  })
})

describe('Anfrage an Claude', () => {
  it('enthält Ziel, Datum und das Format', () => {
    const p = buildPlanPrompt({ title: 'Halbmarathon laufen', why: 'Gesundheit', deadline: '2027-09-01', context: 'Laufe 5 km', timePerWeek: '4 Stunden', milestones: [] }, '2026-12-05')
    expect(p).toContain('Ziel: Halbmarathon laufen')
    expect(p).toContain('Bis wann: 1.9.2027')
    expect(p).toContain('Heute ist der 5.12.2026')
    expect(p).toContain('HAIN-PLAN')
    expect(p).toContain('Rückfragen')
  })
  it('beim Überarbeiten geht der Plan samt Haken mit', () => {
    const p = buildPlanPrompt(
      { title: 'X', milestones: [{ id: 'a', title: 'A', due: '2027-01-01', tasks: [{ id: '1', title: 'Erledigt', done: true }, { id: '2', title: 'Offen', done: false }] }] },
      '2026-12-05',
      true,
    )
    expect(p).toContain('## A | bis 2027-01-01\n- [x] Erledigt\n- Offen')
    expect(p).toContain('1 von 2 Aufträgen')
  })
})

describe('Aufträge einer Woche', () => {
  it('findet abgehakte Aufträge nach Ortsdatum', () => {
    const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime()
    const goal = {
      id: 'g', title: 'Ziel', emoji: '🏃', order: 1, deleted: false, createdAt: 1, updatedAt: 1,
      milestones: [{ id: 'm', title: 'M', tasks: [
        { id: 'a', title: 'vor der Woche', done: true, doneAt: at(2026, 11, 29, 23) },
        { id: 'b', title: 'Montag früh', done: true, doneAt: at(2026, 11, 30, 0) },
        { id: 'c', title: 'Sonntag spät', done: true, doneAt: at(2026, 12, 6, 23) },
        { id: 'd', title: 'offen', done: false },
      ] }],
    }
    expect(tasksDoneIn([goal], '2026-11-30', '2026-12-06').map((x) => x.task.id)).toEqual(['b', 'c'])
  })
})

describe('Plan lesen: Riesentext', () => {
  it('bleibt schnell und liest nur den Anfang', () => {
    const huge = `HAIN-PLAN\n## Etappe | bis 2027-01-31\n- Auftrag\n${'x '.repeat(200_000)}bis${' '.repeat(50_000)}`
    const t = performance.now()
    const p = parsePlan(huge)
    expect(performance.now() - t).toBeLessThan(500)
    expect(p?.[0].tasks[0].title).toBe('Auftrag')
  })
})
