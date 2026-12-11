/**
 * Erfolge aus den aktuellen Daten berechnen und neu freigeschaltete melden.
 */
import { useEffect, useMemo } from 'react'
import { doneFor, excusedSet, excusesFor, useAllHabits, useBigGoals, useDoneMap, useExcuseMap, useMeta, useMoodMap, useNoteCount, usePeriodGoals, useRoutines, useSettings, useTickStats, useToday, useWorkoutSets, useWorkouts, useBodyWeights } from '../db/hooks'
import { TIERS, computeAchievements, type Achievement } from '../domain/achievements'
import { summarize } from '../domain/summary'
import { showToast } from '../lib/toast'

export function useAchievements(): Achievement[] | undefined {
  // Archivierte zählen mit: Ein Erfolg soll nicht verschwinden, nur weil etwas pausiert
  const habits = useAllHabits()
  const doneMap = useDoneMap()
  const excuseMap = useExcuseMap()
  const notes = useNoteCount()
  const lastBackupAt = useMeta<number>('lastBackupAt')
  const today = useToday()
  const { dayStartHour } = useSettings()
  const ticks = useTickStats(dayStartHour)
  const routines = useRoutines()
  const moods = useMoodMap()
  const bigGoals = useBigGoals()
  const periodGoals = usePeriodGoals()
  const workoutSets = useWorkoutSets()
  const workouts = useWorkouts()
  const weights = useBodyWeights()

  return useMemo(() => {
    if (!habits || !doneMap || !excuseMap || notes === undefined || lastBackupAt === undefined || !ticks || !routines || !moods || !bigGoals || !periodGoals || !workoutSets || !workouts || !weights) return undefined
    const items = habits.map((habit) => {
      const done = doneFor(doneMap, habit.id)
      const excused = excusedSet(excusesFor(excuseMap, habit.id))
      return { habit, done, excused, summary: summarize(habit, done, today, excused) }
    })
    return computeAchievements({ items, today, notes, backedUp: !!lastBackupAt, ticks, routines, moods: moods.size, bigGoals, periodGoals, workoutSets, workouts, weighDays: weights.length })
  }, [habits, doneMap, excuseMap, notes, lastBackupAt, ticks, today, routines, moods, bigGoals, periodGoals, workoutSets, workouts, weights])
}

// v2: mit dem großen Abzeichen-Update neu – sonst kämen alle neuen auf einmal
const SEEN_KEY = 'hain.erfolge.v2'

/**
 * Unsichtbar in App eingebunden: meldet neu freigeschaltete Erfolge als
 * Hinweis. Beim allerersten Mal wird nur still gemerkt, was schon erreicht
 * ist – sonst käme nach einem Update eine Flut von Meldungen.
 */
export function AchievementWatcher() {
  const list = useAchievements()

  useEffect(() => {
    if (!list) return
    // Kurz warten, bis alle Daten geladen sind – sonst kommen die Meldungen in mehreren Schüben
    const timer = window.setTimeout(() => announce(list), 1200)
    return () => window.clearTimeout(timer)
  }, [list])

  return null
}

/** Neu Freigeschaltetes melden (mehrere auf einmal als ein Hinweis) und merken */
function announce(list: Achievement[]) {
  const achieved = list.filter((a) => a.achieved)
  let seen: string[] | null = null
  try {
    seen = JSON.parse(localStorage.getItem(SEEN_KEY) ?? 'null')
  } catch {
    seen = null
  }
  if (seen) {
    const fresh = achieved.filter((a) => !seen!.includes(a.id))
    if (fresh.length === 1) showToast(`${TIERS[fresh[0].tier].label}-Erfolg: ${fresh[0].title}`, fresh[0].emoji, 3800)
    else if (fresh.length > 1) {
      const names = fresh.slice(0, 2).map((a) => a.title).join(', ')
      showToast(`${fresh.length} neue Erfolge: ${names}${fresh.length > 2 ? ' …' : ''}`, '🏆', 4500)
    }
  }
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(achieved.map((a) => a.id)))
  } catch {
    /* privater Modus – dann eben ohne Merken */
  }
}
