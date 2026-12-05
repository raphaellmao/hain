/**
 * Schreibzugriffe für das Trainingstagebuch.
 */
import { db } from './schema'
import type { DateStr } from '../domain/dates'
import { EXERCISE_NAME_MAX, MAX_REPS, MAX_WEIGHT } from '../domain/gym'
import type { Exercise, WorkoutSet } from '../domain/types'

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

export async function updateExercise(id: string, patch: { name?: string; bodyweight?: boolean }): Promise<void> {
  const name = patch.name?.trim().replace(/\s+/g, ' ').slice(0, EXERCISE_NAME_MAX)
  await db.exercises.update(id, {
    ...(name ? { name } : {}),
    ...(patch.bodyweight !== undefined ? { bodyweight: patch.bodyweight || undefined } : {}),
    updatedAt: Date.now(),
  })
}

/** Übung samt ihrer Sätze löschen (weich) */
export async function deleteExercise(id: string): Promise<void> {
  await db.transaction('rw', db.exercises, db.workoutSets, async () => {
    const now = Date.now()
    await db.exercises.update(id, { deleted: true, updatedAt: now })
    await db.workoutSets.where('exerciseId').equals(id).modify({ deleted: true, updatedAt: now })
  })
}

export async function addSet(exerciseId: string, date: DateStr, weight: number, reps: number): Promise<WorkoutSet> {
  const now = Date.now()
  const set: WorkoutSet = { id: crypto.randomUUID(), exerciseId, date, weight: clampWeight(weight), reps: clampReps(reps), deleted: false, createdAt: now, updatedAt: now }
  await db.workoutSets.add(set)
  return set
}

export async function updateSet(id: string, weight: number, reps: number): Promise<void> {
  await db.workoutSets.update(id, { weight: clampWeight(weight), reps: clampReps(reps), updatedAt: Date.now() })
}

export async function deleteSet(id: string): Promise<void> {
  await db.workoutSets.update(id, { deleted: true, updatedAt: Date.now() })
}
