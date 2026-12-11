import { describe, expect, it } from 'vitest'
import { dayGroups, dayTitle, lastWorkoutDate, nextWorkout, planLabel, plannedOn, weekTraining, workoutDays, WORKOUT_PRESETS } from './workouts'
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

  it('nächstes Workout: das am längsten nicht trainierte, nie trainierte zuerst', () => {
    const beine = { ...wo('beine', 'Beine', ['bank']), order: 3 }
    const leer = { ...wo('leer', 'Leer', []), order: 0 }
    const sets = [set('curl', '2026-12-01', 'arme'), set('bank', '2026-12-03', 'brust')]
    expect(nextWorkout([arme, brust, beine, leer], sets, '2026-12-05')?.workout.id).toBe('beine')
    const sets2 = [...sets, set('bank', '2026-12-04', 'beine')]
    expect(nextWorkout([arme, brust, beine], sets2, '2026-12-05')).toEqual({ workout: arme, last: '2026-12-01', planned: false })
    // heute schon trainiert → nicht mehr vorgeschlagen
    expect(nextWorkout([arme], [set('curl', '2026-12-05', 'arme')], '2026-12-05')).toBeNull()
  })

  it('Wochenplan geht vor: heute geplantes Workout, auch wenn ein anderes länger her ist', () => {
    // 2026-12-05 ist ein Samstag (5), 2026-12-07 ein Montag (0)
    const brustMo = { ...brust, days: [0, 3] }
    const sets = [set('bank', '2026-12-04', 'brust')]
    expect(nextWorkout([arme, brustMo], sets, '2026-12-07')).toMatchObject({ workout: { id: 'brust' }, planned: true })
    // Samstag ist nichts geplant → wieder das, was am längsten her ist
    expect(nextWorkout([arme, brustMo], sets, '2026-12-05')).toMatchObject({ workout: { id: 'arme' }, planned: false })
    expect(plannedOn([arme, brustMo], '2026-12-10').map((w) => w.id)).toEqual(['brust'])
    expect(planLabel([3, 0])).toBe('Mo · Do')
  })

  it('Training einer Woche mit Vergleich und neuen Bestwerten', () => {
    const w = (exerciseId: string, date: string, weight: number, reps: number, workoutId?: string): WorkoutSet => ({ ...set(exerciseId, date, workoutId), weight, reps })
    const sets = [
      w('bank', '2026-11-25', 80, 8, 'brust'),
      w('bank', '2026-11-25', 80, 8, 'brust'),
      w('bank', '2026-12-01', 82.5, 8, 'brust'),
      w('bank', '2026-12-01', 82.5, 7, 'brust'),
      w('curl', '2026-12-03', 20, 10, 'arme'),
      w('curl', '2026-12-05', 20, 10, 'arme'),
      w('bank', '2026-12-08', 90, 5),
    ]
    const t = weekTraining(sets, exercises, [arme, brust], '2026-11-30')
    expect([t.days, t.sets, t.volume, t.prevDays, t.prevVolume]).toEqual([3, 4, 82.5 * 15 + 400, 1, 1280])
    expect(t.workouts.map((x) => [x.workout.id, x.days])).toEqual([['brust', 1], ['arme', 2]])
    // Bankdrücken 82,5 × 8 schlägt die Vorwoche; Curls am 5. nur gleich gut → kein Rekord, am 3. erstes Mal → kein Rekord
    expect(t.records.map((r) => [r.exercise.id, r.set.weight, r.set.reps])).toEqual([['bank', 82.5, 8]])
  })
})
