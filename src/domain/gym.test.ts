import { describe, expect, it } from 'vitest'
import { bestSet, compareSessions, compareTarget, countRecords, deltaTo, e1rm, formatSet, formatWeight, isRecord, parseWeight, platesFor, previousSession, progressionFor, recordsOf, sessionsOf, signed, suggestSet, trainingDays } from './gym'
import type { WorkoutSet } from './types'

let t = 0
const set = (date: string, weight: number, reps: number, exerciseId = 'bank'): WorkoutSet => ({
  id: `s${++t}`,
  exerciseId,
  date,
  weight,
  reps,
  deleted: false,
  createdAt: ++t,
  updatedAt: t,
})

const sets = [
  set('2026-11-28', 75, 8),
  set('2026-11-28', 75, 8),
  set('2026-12-02', 80, 8),
  set('2026-12-02', 80, 8),
  set('2026-12-02', 80, 7),
  set('2026-12-05', 82.5, 6),
  set('2026-12-05', 80, 9),
  set('2026-12-05', 50, 10, 'kniebeuge'),
]

describe('Trainings', () => {
  const sessions = sessionsOf(sets, 'bank')
  it('gruppiert nach Tag, neuestes zuerst', () => {
    expect(sessions.map((s) => s.date)).toEqual(['2026-12-05', '2026-12-02', '2026-11-28'])
    expect(sessions[1].sets.map((s) => s.reps)).toEqual([8, 8, 7])
  })
  it('vergleicht mit dem letzten Training davor, Satz für Satz', () => {
    const prev = previousSession(sessions, '2026-12-05')!
    expect(prev.date).toBe('2026-12-02')
    expect(deltaTo(sessions[0].sets[0], compareTarget(prev, 0))).toEqual({ weight: 2.5, reps: -2 })
    expect(deltaTo(sessions[0].sets[1], compareTarget(prev, 1))).toEqual({ weight: 0, reps: 1 })
    // mehr Sätze als damals: mit dem letzten von damals
    expect(compareTarget(prev, 5)?.reps).toBe(7)
    expect(compareTarget(null, 0)).toBeUndefined()
  })
  it('Volumen und bester Satz gegen das letzte Mal', () => {
    const c = compareSessions(sessions[0].sets, previousSession(sessions, '2026-12-05'))
    expect(c.volume).toBe(82.5 * 6 + 80 * 9)
    // heute erst 2 Sätze: Summen gegen die ersten 2 Sätze von damals, Bestwert gegen alles
    expect(c.partial).toBe(2)
    expect(c.prevVolume).toBe(80 * 16)
    expect(c.prevReps).toBe(16)
    const full = compareSessions([...sessions[0].sets, set('2026-12-05', 80, 8)], previousSession(sessions, '2026-12-05'))
    expect(full.partial).toBeNull()
    expect(full.prevVolume).toBe(80 * 23)
    expect(c.best).toBeCloseTo(e1rm(80, 9))
    expect(c.prevBest).toBeCloseTo(e1rm(80, 8))
  })
  it('Bestwerte', () => {
    const r = recordsOf(sessions)
    expect(r.maxWeight).toEqual({ weight: 82.5, reps: 6, date: '2026-12-05' })
    expect(r.bestE1rm?.weight).toBe(80)
    expect(r.bestE1rm?.reps).toBe(9)
    expect(r.maxVolume?.date).toBe('2026-12-02')
    expect(r.sessions).toBe(3)
  })
  it('Rekord nur gegen frühere Sätze, nie beim allerersten Training', () => {
    expect(isRecord(sessions[2].sets[0], sessions)).toBe(false)
    expect(isRecord(sessions[1].sets[0], sessions)).toBe(true)
    expect(isRecord(sessions[1].sets[1], sessions)).toBe(false)
    expect(isRecord(sessions[0].sets[1], sessions)).toBe(true)
    expect(countRecords(sets)).toBe(2)
  })
  it('Trainingstage über alle Übungen', () => {
    expect(trainingDays(sets).size).toBe(3)
  })
  it('schlägt den nächsten Satz vor', () => {
    expect(suggestSet([], previousSession(sessions, '2026-12-05'))).toEqual({ weight: 80, reps: 8 })
    expect(suggestSet([sessions[0].sets[0]], null)).toEqual({ weight: 82.5, reps: 6 })
    expect(suggestSet([], null, true)).toEqual({ weight: 0, reps: 10 })
  })
})

describe('Progression', () => {
  const sess = (date: string, ...s: [number, number][]) => ({ date, sets: s.map(([w, r]) => set(date, w, r)) })
  it('alle Sätze geschafft → mehr Gewicht (2,5 kg, unter 20 kg 2 kg)', () => {
    const p = progressionFor(sess('2026-12-02', [80, 8], [80, 8], [80, 8]))
    expect(p).toMatchObject({ kind: 'gewicht', weight: 82.5, reps: 8 })
    expect(p?.text).toBe('Alle Sätze geschafft – heute 82,5 kg × 8')
    expect(progressionFor(sess('2026-12-02', [14, 12], [14, 12]))).toMatchObject({ kind: 'gewicht', weight: 16, reps: 12 })
  })
  it('Aufwärmsätze zählen nicht, nur das Arbeitsgewicht', () => {
    expect(progressionFor(sess('2026-12-02', [40, 10], [80, 6], [80, 6]))).toMatchObject({ kind: 'gewicht', weight: 82.5, reps: 6 })
  })
  it('ein Satz eingebrochen → Gewicht halten', () => {
    const p = progressionFor(sess('2026-12-02', [80, 8], [80, 8], [80, 6]))
    expect(p).toMatchObject({ kind: 'halten', weight: 80, reps: 8 })
    expect(p?.text).toBe('Bleib bei 80 kg – Ziel: 3 × 8 Wdh')
  })
  it('Körpergewicht → eine Wiederholung mehr', () => {
    expect(progressionFor(sess('2026-12-02', [0, 10], [0, 10]), true)).toMatchObject({ kind: 'wdh', weight: 0, reps: 11 })
    expect(progressionFor(sess('2026-12-02', [0, 10], [0, 7]), true)?.text).toContain('Bleib bei Körpergewicht')
  })
  it('ohne letztes Training kein Hinweis; Vorschlag folgt der Progression', () => {
    expect(progressionFor(null)).toBeNull()
    expect(suggestSet([], sess('2026-12-02', [60, 5], [60, 5]))).toEqual({ weight: 62.5, reps: 5 })
  })
})

describe('Rechnen und Anzeigen', () => {
  it('geschätztes Maximum nach Epley', () => {
    expect(e1rm(100, 1)).toBe(100)
    expect(e1rm(100, 10)).toBeCloseTo(133.33, 1)
    expect(bestSet([{ weight: 100, reps: 1 }, { weight: 90, reps: 5 }])).toEqual({ weight: 90, reps: 5 })
  })
  it('Eingabe mit Komma', () => {
    expect(parseWeight('82,5')).toBe(82.5)
    expect(parseWeight('80')).toBe(80)
    expect(parseWeight('')).toBeNull()
    expect(parseWeight('abc')).toBeNull()
    expect(parseWeight('-5')).toBeNull()
  })
  it('Anzeige', () => {
    expect(formatWeight(82.5)).toBe('82,5 kg')
    expect(formatWeight(0, true)).toBe('KG')
    expect(formatWeight(10, true)).toBe('KG + 10 kg')
    expect(formatSet({ weight: 82.5, reps: 6 })).toBe('82,5 × 6')
    expect(formatSet({ weight: 0, reps: 12 }, true)).toBe('KG × 12')
    expect(signed(2.5, 'kg')).toBe('+2,5 kg')
    expect(signed(-1, 'Wdh')).toBe('−1 Wdh')
  })
})

describe('Scheibenrechner', () => {
  it('größte Scheiben zuerst, pro Seite', () => {
    expect(platesFor(107.5)).toEqual({ perSide: [25, 15, 2.5, 1.25], rest: 0 })
    expect(platesFor(60)).toEqual({ perSide: [20], rest: 0 })
    expect(platesFor(20)).toEqual({ perSide: [], rest: 0 })
  })
  it('nicht genau ladbar → Rest; leichter als die Stange → null', () => {
    expect(platesFor(61)).toEqual({ perSide: [20], rest: 1 })
    expect(platesFor(15)).toBeNull()
  })
})
