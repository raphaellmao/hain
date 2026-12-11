/**
 * Schreibzugriffe für das Trainingstagebuch.
 */
import { db } from './schema'
import type { DateStr } from '../domain/dates'
import { cleanKg } from '../domain/bodyWeight'
import { EXERCISE_NAME_MAX, EXERCISE_NOTE_MAX, MAX_REPS, MAX_WEIGHT, REST_MAX, REST_MIN } from '../domain/gym'
import { MAX_WORKOUT_EXERCISES, WORKOUT_NAME_MAX } from '../domain/workouts'
import type { Exercise, Workout, WorkoutSet } from '../domain/types'

const clampWeight = (w: number) => Math.min(MAX_WEIGHT, Math.max(0, Math.round(w * 100) / 100))
const clampReps = (r: number) => Math.min(MAX_REPS, Math.max(1, Math.round(r)))

/** Übung anlegen – gibt es den Namen schon, wird die vorhandene genommen */
export async function createExercise(name: string, bodyweight = false): Promise<string> {
  const n = name.trim().replace(/\s+/g, ' ').slice(0, EXERCISE_NAME_MAX)
  if (!n) throw new Error('Name fehlt')
  const all = (await db.exercises.toArray()).filter((e) => !e.deleted)
  const same = all.find((e) => e.name.toLocaleLowerCase('de') === n.toLocaleLowerCase('de'))
  if (same) return same.id
  const now = Date.now()
  const ex: Exercise = {
    id: crypto.randomUUID(),
    name: n,
    ...(bodyweight ? { bodyweight: true } : {}),
    order: all.reduce((m, e) => Math.max(m, e.order), 0) + 1,
    deleted: false,
    createdAt: now,
    updatedAt: now,
  }
  await db.exercises.add(ex)
  return ex.id
}

/** Pause einer Übung merken (in 15-Sekunden-Schritten, 15 s bis 10 min) */
export async function setRestSeconds(id: string, seconds: number): Promise<void> {
  const s = Math.min(REST_MAX, Math.max(REST_MIN, Math.round(seconds / 15) * 15))
  await db.exercises.update(id, { restSeconds: s, updatedAt: Date.now() })
}

export async function updateExercise(id: string, patch: { name?: string; bodyweight?: boolean; note?: string }): Promise<void> {
  const name = patch.name?.trim().replace(/\s+/g, ' ').slice(0, EXERCISE_NAME_MAX)
  const note = patch.note?.trim().slice(0, EXERCISE_NOTE_MAX)
  await db.exercises.update(id, {
    ...(name ? { name } : {}),
    ...(patch.bodyweight !== undefined ? { bodyweight: patch.bodyweight || undefined } : {}),
    // leere Notiz = keine Notiz
    ...(patch.note !== undefined ? { note: note || undefined } : {}),
    updatedAt: Date.now(),
  })
}

/** Übung samt ihrer Sätze löschen (weich) und aus allen Workouts nehmen */
export async function deleteExercise(id: string): Promise<void> {
  await db.transaction('rw', db.exercises, db.workoutSets, db.workouts, async () => {
    const now = Date.now()
    await db.exercises.update(id, { deleted: true, updatedAt: now })
    await db.workoutSets.where('exerciseId').equals(id).modify({ deleted: true, updatedAt: now })
    await db.workouts
      .filter((w) => w.exerciseIds.includes(id))
      .modify((w) => {
        w.exerciseIds = w.exerciseIds.filter((x) => x !== id)
        w.updatedAt = now
      })
  })
}

export async function addSet(exerciseId: string, date: DateStr, weight: number, reps: number, workoutId?: string): Promise<WorkoutSet> {
  const now = Date.now()
  const set: WorkoutSet = {
    id: crypto.randomUUID(),
    exerciseId,
    date,
    weight: clampWeight(weight),
    reps: clampReps(reps),
    ...(workoutId ? { workoutId } : {}),
    deleted: false,
    createdAt: now,
    updatedAt: now,
  }
  await db.workoutSets.add(set)
  return set
}

export async function updateSet(id: string, weight: number, reps: number): Promise<void> {
  await db.workoutSets.update(id, { weight: clampWeight(weight), reps: clampReps(reps), updatedAt: Date.now() })
}

export async function deleteSet(id: string): Promise<void> {
  await db.workoutSets.update(id, { deleted: true, updatedAt: Date.now() })
}

/** Eintrag in der Übungsliste eines Workouts: vorhandene Übung oder neue (nur Name) */
export type WorkoutItem = { id: string } | { name: string; bodyweight?: boolean }

/** Workout anlegen oder ändern – neue Übungen werden dabei angelegt */
export async function saveWorkout(input: { name: string; emoji: string; items: WorkoutItem[]; days?: number[] }, id?: string): Promise<string> {
  const name = input.name.trim().replace(/\s+/g, ' ').slice(0, WORKOUT_NAME_MAX)
  if (!name) throw new Error('Name fehlt')
  const exerciseIds: string[] = []
  for (const it of input.items.slice(0, MAX_WORKOUT_EXERCISES)) {
    const eid = 'id' in it ? it.id : await createExercise(it.name, it.bodyweight)
    if (!exerciseIds.includes(eid)) exerciseIds.push(eid)
  }
  // Wochenplan: nur gültige Tage, sortiert, ohne Doppelte (leer = frei im Wechsel)
  const days = [...new Set((input.days ?? []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
  const now = Date.now()
  if (id) {
    await db.workouts.update(id, { name, emoji: input.emoji, exerciseIds, days: days.length ? days : undefined, updatedAt: now })
    return id
  }
  const all = (await db.workouts.toArray()).filter((w) => !w.deleted)
  const w: Workout = {
    id: crypto.randomUUID(),
    name,
    emoji: input.emoji,
    exerciseIds,
    ...(days.length ? { days } : {}),
    order: all.reduce((m, x) => Math.max(m, x.order), 0) + 1,
    deleted: false,
    createdAt: now,
    updatedAt: now,
  }
  await db.workouts.add(w)
  return w.id
}

/** Workout löschen – die Übungen und alle Sätze bleiben */
export async function deleteWorkout(id: string): Promise<void> {
  await db.workouts.update(id, { deleted: true, updatedAt: Date.now() })
}

/** Workouts neu ordnen (Liste der Kennungen in neuer Reihenfolge) */
export async function reorderWorkouts(ids: string[]): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.workouts, async () => {
    for (const [i, id] of ids.entries()) await db.workouts.update(id, { order: i + 1, updatedAt: now })
  })
}

// ── Körpergewicht ─────────────────────────────────────────────────────────────

/** Gewicht für einen Tag eintragen oder überschreiben (ein Wert pro Tag) */
export async function setBodyWeight(date: DateStr, kg: number): Promise<void> {
  const v = cleanKg(kg)
  if (v === null) throw new Error('Unplausibles Gewicht')
  await db.bodyWeights.put({ id: date, date, kg: v, deleted: false, updatedAt: Date.now() })
}

/** Eintrag eines Tages löschen (weich) */
export async function deleteBodyWeight(date: DateStr): Promise<void> {
  await db.bodyWeights.update(date, { deleted: true, updatedAt: Date.now() })
}
