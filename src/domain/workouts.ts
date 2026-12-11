/**
 * Workouts: Übungen unter einer Überschrift („💪 Arme“ mit vier Übungen).
 * Gespeichert wird nur die Zusammenstellung; welche Übung an einem Tag zu
 * welchem Workout gehörte, steht am Satz (`workoutId`).
 */
import { addDays, weekdayMon0, type DateStr } from './dates'
import { isRecord, scoreOf, sessionsOf, volumeOf } from './gym'
import type { Exercise, Workout, WorkoutSet } from './types'

export const WORKOUT_NAME_MAX = 40
export const MAX_WORKOUT_EXERCISES = 20
export const WORKOUT_EMOJIS = ['💪', '🏋️', '🦵', '🔥', '🛡️', '🪽', '⚡', '🎯', '🧱', '🤸', '🏃', '🥊']

/** Vorlagen: Name, Symbol und passende Übungen (Namen wie in EXERCISE_PRESETS) */
export const WORKOUT_PRESETS: { name: string; emoji: string; exercises: string[] }[] = [
  { name: 'Brust', emoji: '🛡️', exercises: ['Bankdrücken', 'Schrägbankdrücken', 'Butterfly', 'Dips'] },
  { name: 'Rücken', emoji: '🪽', exercises: ['Klimmzüge', 'Latzug', 'Langhantelrudern', 'Kreuzheben'] },
  { name: 'Arme', emoji: '💪', exercises: ['Bizepscurls', 'Hammercurls', 'Trizepsdrücken', 'French Press'] },
  { name: 'Beine', emoji: '🦵', exercises: ['Kniebeugen', 'Beinpresse', 'Rumänisches Kreuzheben', 'Wadenheben'] },
  { name: 'Schultern', emoji: '⚡', exercises: ['Schulterdrücken', 'Seitheben', 'Face Pulls', 'Reverse Flys'] },
  { name: 'Ganzkörper', emoji: '🔥', exercises: ['Kniebeugen', 'Bankdrücken', 'Langhantelrudern', 'Schulterdrücken'] },
]

export interface DayGroup {
  /** null = ohne Workout eingetragen */
  workout: Workout | null
  exercises: Exercise[]
}

/** Eine Übung, die heute dazugenommen wurde, aber noch keinen Satz hat */
export interface PendingEntry {
  id: string
  workoutId?: string
}

/**
 * Übungen eines Tages, gruppiert nach Workout – in der Reihenfolge, in der die
 * Workouts begonnen wurden. Innerhalb eines Workouts gilt dessen Reihenfolge;
 * Übungen ohne (noch vorhandenes) Workout kommen in die Gruppe ohne Überschrift.
 */
export function dayGroups(daySets: WorkoutSet[], pending: PendingEntry[], workouts: Workout[], exercises: Exercise[]): DayGroup[] {
  const byId = new Map(exercises.map((e) => [e.id, e]))
  const wById = new Map(workouts.map((w) => [w.id, w]))
  // Übung → Workout und erster Zeitpunkt
  const info = new Map<string, { workoutId: string | null; first: number }>()
  for (const s of [...daySets].sort((a, b) => a.createdAt - b.createdAt)) {
    if (!info.has(s.exerciseId)) info.set(s.exerciseId, { workoutId: s.workoutId && wById.has(s.workoutId) ? s.workoutId : null, first: s.createdAt })
  }
  pending.forEach((p, i) => {
    if (!info.has(p.id)) info.set(p.id, { workoutId: p.workoutId && wById.has(p.workoutId) ? p.workoutId : null, first: Number.MAX_SAFE_INTEGER - pending.length + i })
  })

  const groups = new Map<string | null, { first: number; ids: { id: string; first: number }[] }>()
  for (const [id, x] of info) {
    if (!byId.has(id)) continue
    const g = groups.get(x.workoutId) ?? { first: x.first, ids: [] }
    g.first = Math.min(g.first, x.first)
    g.ids.push({ id, first: x.first })
    groups.set(x.workoutId, g)
  }

  return [...groups.entries()]
    .sort((a, b) => a[1].first - b[1].first)
    .map(([wid, g]) => {
      const workout = wid ? wById.get(wid)! : null
      const pos = (id: string) => {
        const i = workout ? workout.exerciseIds.indexOf(id) : -1
        return i < 0 ? Number.MAX_SAFE_INTEGER : i
      }
      const ids = g.ids.sort((a, b) => pos(a.id) - pos(b.id) || a.first - b.first).map((x) => x.id)
      return { workout, exercises: ids.map((id) => byId.get(id)!) }
    })
}

/** Letzter Tag, an dem das Workout trainiert wurde */
export function lastWorkoutDate(sets: WorkoutSet[], workoutId: string, before?: DateStr): DateStr | null {
  let last: DateStr | null = null
  for (const s of sets) if (s.workoutId === workoutId && (!before || s.date < before) && (!last || s.date > last)) last = s.date
  return last
}

/** Wie oft das Workout trainiert wurde (Tage) */
export function workoutDays(sets: WorkoutSet[], workoutId: string): number {
  return new Set(sets.filter((s) => s.workoutId === workoutId).map((s) => s.date)).size
}

/**
 * Welches Workout ist als Nächstes dran? Das, dessen letztes Training am längsten
 * her ist (noch nie trainierte zuerst, dann nach Reihenfolge) – so wechseln sich
 * „Arme“, „Brust“, „Beine“ von selbst ab. Heute schon trainierte zählen nicht.
 */
export function nextWorkout(workouts: Workout[], sets: WorkoutSet[], today: DateStr): { workout: Workout; last: DateStr | null; planned: boolean } | null {
  const wd = weekdayMon0(today)
  const open = [...workouts]
    .sort((a, b) => a.order - b.order)
    .filter((w) => w.exerciseIds.length > 0 && !sets.some((s) => s.workoutId === w.id && s.date === today))
  // Laut Wochenplan heute dran? Das geht vor – sonst das, was am längsten her ist
  const planned = open.find((w) => w.days?.includes(wd))
  if (planned) return { workout: planned, last: lastWorkoutDate(sets, planned.id, today), planned: true }
  let best: { workout: Workout; last: DateStr | null; planned: boolean } | null = null
  for (const w of open) {
    const last = lastWorkoutDate(sets, w.id, today)
    if (!best || (last ?? '') < (best.last ?? '')) best = { workout: w, last, planned: false }
  }
  return best
}

/** Workouts, die laut Wochenplan an diesem Tag dran sind */
export const plannedOn = (workouts: Workout[], day: DateStr) => workouts.filter((w) => w.days?.includes(weekdayMon0(day)))

/** „Mo · Do“ – Kurzform des Wochenplans */
export const planLabel = (days: number[] | undefined) => (days?.length ? [...days].sort().map((d) => WEEKDAY_SHORT[d]).join(' · ') : '')
const WEEKDAY_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']

export interface WeekTraining {
  days: number
  sets: number
  volume: number
  /** Vorwoche zum Vergleich */
  prevDays: number
  prevVolume: number
  /** Workouts der Woche mit Anzahl der Tage („💪 Arme“ ×2) */
  workouts: { workout: Workout; days: number }[]
  /** neue Bestwerte der Woche, je Übung der beste */
  records: { exercise: Exercise; set: WorkoutSet }[]
}

/** Training einer Woche (Montag bis Sonntag) für den Wochenrückblick */
export function weekTraining(sets: WorkoutSet[], exercises: Exercise[], workouts: Workout[], monday: DateStr): WeekTraining {
  const end = addDays(monday, 6)
  const inWeek = (d: DateStr, from: DateStr, to: DateStr) => d >= from && d <= to
  const week = sets.filter((s) => !s.deleted && inWeek(s.date, monday, end))
  const prev = sets.filter((s) => !s.deleted && inWeek(s.date, addDays(monday, -7), addDays(monday, -1)))

  const wDays = new Map<string, Set<DateStr>>()
  for (const s of week) if (s.workoutId) wDays.set(s.workoutId, (wDays.get(s.workoutId) ?? new Set()).add(s.date))
  const byW = new Map(workouts.map((w) => [w.id, w]))

  const records: WeekTraining['records'] = []
  for (const ex of exercises) {
    const sessions = sessionsOf(sets, ex.id)
    let best: WorkoutSet | null = null
    for (const s of week) if (s.exerciseId === ex.id && isRecord(s, sessions) && (!best || scoreOf(s) > scoreOf(best))) best = s
    if (best) records.push({ exercise: ex, set: best })
  }

  return {
    days: new Set(week.map((s) => s.date)).size,
    sets: week.length,
    volume: volumeOf(week),
    prevDays: new Set(prev.map((s) => s.date)).size,
    prevVolume: volumeOf(prev),
    workouts: [...wDays.entries()].filter(([id]) => byW.has(id)).map(([id, d]) => ({ workout: byW.get(id)!, days: d.size })),
    records,
  }
}

/** „Arme, Brust“ – Überschriften eines vergangenen Tages, dazu einzelne Übungen ohne Workout */
export function dayTitle(daySets: WorkoutSet[], workouts: Workout[], exercises: Exercise[]): string[] {
  const groups = dayGroups(daySets, [], workouts, exercises)
  return groups.flatMap((g) => (g.workout ? [`${g.workout.emoji} ${g.workout.name}`] : g.exercises.map((e) => e.name)))
}
