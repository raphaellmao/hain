import { describe, expect, it } from 'vitest'
import { dayGroups, dayTitle, lastWorkoutDate, workoutDays, WORKOUT_PRESETS } from './workouts'
import { EXERCISE_PRESETS } from './gym'
import type { Exercise, Workout, WorkoutSet } from './types'

const ex = (id: string, name: string): Exercise => ({ id, name, order: 1, deleted: false, createdAt: 1, updatedAt: 1 })
const exercises = [ex('curl', 'Bizepscurls'), ex('ham', 'Hammercurls'), ex('tri', 'Trizepsdrücken'), ex('bank', 'Bankdrücken'), ex('dips', 'Dips')]
const wo = (id: string, name: string, exerciseIds: string[]): Workout => ({ id, name, emoji: '💪', exerciseIds, order: 1, deleted: false, createdAt: 1, updatedAt: 1 })
const arme = wo('arme', 'Arme', ['curl', 'ham', 'tri'])
const brust = wo('brust', 'Brust', ['bank', 'dips'])
let t = 0
const set = (exerciseId: string, date: string, workoutId?: string): WorkoutSet => ({
  id: `s${++t}`, exerciseId, date, weight: 20, reps: 10, ...(workoutId ? { workoutId } : {}), deleted: false, createdAt: ++t, updatedAt: t,
})

describe('Workouts', () => {
  it('Vorlagen nutzen nur bekannte Übungen', () => {
    const known = new Set(EXERCISE_PRESETS.map((p) => p.name))
    for (const p of WORKOUT_PRESETS) for (const e of p.exercises) expect(known.has(e), `${p.name}: ${e}`).toBe(true)
  })

  it('gruppiert einen Tag nach Workout, in der Reihenfolge des Workouts', () => {
    const day = [set('tri', '2026-12-05', 'arme'), set('curl', '2026-12-05', 'arme'), set('bank', '2026-12-05')]
    const g = dayGroups(day, [{ id: 'ham', workoutId: 'arme' }], [arme, brust], exercises)
    expect(g.map((x) => x.workout?.name ?? null)).toEqual(['Arme', null])
    // Reihenfolge wie im Workout, auch die noch leere Übung
    expect(g[0].exercises.map((e) => e.id)).toEqual(['curl', 'ham', 'tri'])
    expect(g[1].exercises.map((e) => e.id)).toEqual(['bank'])
  })

  it('gestartete, noch leere Workouts stehen hinter denen mit Sätzen', () => {
    const g = dayGroups([set('bank', '2026-12-05', 'brust')], [{ id: 'curl', workoutId: 'arme' }, { id: 'dips', workoutId: 'brust' }], [arme, brust], exercises)
    expect(g.map((x) => x.workout?.id)).toEqual(['brust', 'arme'])
    expect(g[0].exercises.map((e) => e.id)).toEqual(['bank', 'dips'])
  })

  it('gelöschtes Workout: Übungen landen ohne Überschrift', () => {
    const g = dayGroups([set('curl', '2026-12-05', 'weg')], [], [arme], exercises)
    expect(g).toEqual([{ workout: null, exercises: [exercises[0]] }])
  })

  it('Titel vergangener Tage, letzter Tag und Anzahl', () => {
    const sets = [set('curl', '2026-12-01', 'arme'), set('ham', '2026-12-01', 'arme'), set('dips', '2026-12-01'), set('curl', '2026-12-04', 'arme')]
    expect(dayTitle(sets.filter((s) => s.date === '2026-12-01'), [arme], exercises)).toEqual(['💪 Arme', 'Dips'])
    expect(lastWorkoutDate(sets, 'arme')).toBe('2026-12-04')
    expect(lastWorkoutDate(sets, 'arme', '2026-12-04')).toBe('2026-12-01')
    expect(lastWorkoutDate(sets, 'brust')).toBeNull()
    expect(workoutDays(sets, 'arme')).toBe(2)
  })
})
