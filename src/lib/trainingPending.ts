/**
 * Übungen, die an einem Tag dazugenommen wurden, aber noch keinen Satz haben.
 * Keine Tatsache (erst ein Satz ist eine), deshalb nicht in der Datenbank, sondern
 * als Bedienzustand im localStorage: So übersteht ein begonnenes Workout, dass iOS
 * die App im Hintergrund beendet. Lässt sich auch von „Heute“ aus füllen.
 */
import { useSyncExternalStore } from 'react'
import type { DateStr } from '../domain/dates'
import type { PendingEntry } from '../domain/workouts'
import type { Workout } from '../domain/types'

const KEY = 'hain.training.offen'
/** nur die letzten Tage merken – Älteres braucht niemand mehr */
const KEEP_DAYS = 3

function load(): Map<DateStr, PendingEntry[]> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>
    const m = new Map<DateStr, PendingEntry[]>()
    for (const [day, list] of Object.entries(raw)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Array.isArray(list)) continue
      const entries = list.filter((e): e is PendingEntry => !!e && typeof e.id === 'string' && (e.workoutId === undefined || typeof e.workoutId === 'string'))
      if (entries.length) m.set(day, entries)
    }
    return m
  } catch {
    return new Map()
  }
}

function save() {
  try {
    const days = [...pending.keys()].filter((d) => pending.get(d)!.length > 0).sort().slice(-KEEP_DAYS)
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(days.map((d) => [d, pending.get(d)]))))
  } catch {
    // Speicher voll oder gesperrt: dann eben nur bis zum Schließen
  }
}

const pending = typeof localStorage === 'undefined' ? new Map<DateStr, PendingEntry[]>() : load()
let version = 0
const listeners = new Set<() => void>()

function bump() {
  version++
  save()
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
