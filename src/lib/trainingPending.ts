/**
 * Übungen, die an einem Tag dazugenommen wurden, aber noch keinen Satz haben.
 * Liegt bewusst nur im Speicher (nicht in der Datenbank): Erst ein Satz ist eine
 * Tatsache. Bleibt beim Reiterwechsel erhalten und lässt sich auch von „Heute“
 * aus füllen („Workout starten“).
 */
import { useSyncExternalStore } from 'react'
import type { DateStr } from '../domain/dates'
import type { PendingEntry } from '../domain/workouts'
import type { Workout } from '../domain/types'

const pending = new Map<DateStr, PendingEntry[]>()
let version = 0
const listeners = new Set<() => void>()

function bump() {
  version++
  for (const l of listeners) l()
}

export const pendingFor = (day: DateStr): PendingEntry[] => pending.get(day) ?? []

export function addPending(day: DateStr, entries: PendingEntry[]) {
  if (entries.length === 0) return
  const ids = new Set(entries.map((e) => e.id))
  pending.set(day, [...pendingFor(day).filter((x) => !ids.has(x.id)), ...entries])
  bump()
}

export function removePending(day: DateStr, id: string) {
  pending.set(day, pendingFor(day).filter((x) => x.id !== id))
  bump()
}

/** Alle Übungen eines Workouts dazunehmen – außer denen, die heute schon dabei sind */
export function startWorkout(day: DateStr, workout: Workout, alreadyThere: string[]) {
  addPending(
    day,
    workout.exerciseIds.filter((id) => !alreadyThere.includes(id)).map((id) => ({ id, workoutId: workout.id })),
  )
}

/** Zähler, der sich bei jeder Änderung erhöht – zum Neuberechnen in Komponenten */
export function usePendingVersion(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => version,
  )
}
