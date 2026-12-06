/**
 * Pausen-Timer zwischen den Sätzen. Es läuft immer nur einer. Gespeichert wird
 * das Ende als Zeitstempel (localStorage) – so stimmt die Anzeige auch, wenn iOS
 * die App zwischendurch schlafen legt oder beendet.
 */
import { useSyncExternalStore } from 'react'
import { setRestSeconds } from '../db/gymRepo'
import { REST_DEFAULT, REST_MAX, REST_MIN } from '../domain/gym'
import type { Exercise } from '../domain/types'
import { primeAudio } from './beep'

export interface RestState {
  /** Ende der Pause (ms) */
  end: number
  /** Länge in Sekunden (für den Fortschrittsring) */
  total: number
  exerciseId: string
  name: string
}

const KEY = 'hain.pause'
let state: RestState | null = load()
const listeners = new Set<() => void>()

function load(): RestState | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as RestState | null
    // länger als 10 Minuten vorbei: vergessen
    if (!s || typeof s.end !== 'number' || Date.now() - s.end > 10 * 60_000) return null
    return s
  } catch {
    return null
  }
}

function set(next: RestState | null) {
  state = next
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next))
    else localStorage.removeItem(KEY)
  } catch {
    // ohne Speicher läuft der Timer eben nur bis zum Schließen
  }
  for (const l of listeners) l()
}

const clamp = (s: number) => Math.min(REST_MAX, Math.max(REST_MIN, s))

export const restTimer = {
  /** nach einem eingetragenen Satz – mit der zuletzt für diese Übung gewählten Pause */
  start(exercise: Exercise, enabled = true) {
    if (!enabled) return
    primeAudio()
    const total = clamp(exercise.restSeconds ?? REST_DEFAULT)
    set({ end: Date.now() + total * 1000, total, exerciseId: exercise.id, name: exercise.name })
  },
  /** ±15 s – die neue Länge merkt sich die Übung fürs nächste Mal */
  adjust(delta: number) {
    if (!state) return
    const total = clamp(state.total + delta)
    const diff = total - state.total
    if (diff === 0) return
    set({ ...state, total, end: state.end + diff * 1000 })
    void setRestSeconds(state.exerciseId, total)
  },
  stop() {
    set(null)
  },
}

export function useRestTimer(): RestState | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state,
  )
}
