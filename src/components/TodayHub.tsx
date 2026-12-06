import { useMemo } from 'react'
import { navigate, paths } from '../app/router'
import { useBigGoals, useExercises, usePeriodGoals, useWorkouts, useWorkoutSets } from '../db/hooks'
import { setGoalTaskDone } from '../db/goalsRepo'
import { goalProgress, nextTask } from '../domain/bigGoals'
import { diffDays, type DateStr } from '../domain/dates'
import { goalsIn, isReached, periodOf } from '../domain/periodGoals'
import { dayTitle, nextWorkout } from '../domain/workouts'
import { startWorkout } from '../lib/trainingPending'
import { celebrate, tick } from '../lib/haptics'
import { showToast } from '../lib/toast'
import { CheckCircle } from './CheckCircle'
import { IconChevronRight } from './icons'

const ago = (last: DateStr, today: DateStr) => {
  const d = diffDays(last, today)
  return d === 1 ? 'gestern' : d < 7 ? `vor ${d} Tagen` : d < 14 ? 'vor einer Woche' : `vor ${Math.floor(d / 7)} Wochen`
}

/**
 * Auf „Heute“: was bei Training und Zielen gerade dran ist – nächstes Workout,
 * Stand der Wochenziele, nächster Schritt zum großen Ziel. Zeigt nur, was es gibt.
 */
export function TodayHub({ today }: { today: DateStr }) {
  const sets = useWorkoutSets()
  const workouts = useWorkouts()
  const exercises = useExercises()
  const periodGoals = usePeriodGoals()
  const bigGoals = useBigGoals()

  const training = useMemo(() => {
    if (!sets || !workouts || !exercises) return null
    const todaySets = sets.filter((s) => s.date === today)
    if (todaySets.length) return { kind: 'done' as const, title: dayTitle(todaySets, workouts, exercises).join(', '), sets: todaySets.length }
    const next = nextWorkout(workouts, sets, today)
    if (next) return { kind: 'next' as const, ...next }
    const last = sets.reduce<DateStr | null>((m, s) => (s.date < today && (!m || s.date > m) ? s.date : m), null)
    return last ? { kind: 'last' as const, last } : null
  }, [sets, workouts, exercises, today])

  const week = useMemo(() => (periodGoals ? goalsIn(periodGoals, 'woche', periodOf('woche', today)) : []), [periodGoals, today])
  const step = useMemo(() => {
    for (const g of bigGoals ?? []) {
      if (g.achievedOn) continue
      const n = nextTask(g)
      if (n) return { goal: g, ...n }
    }
    return null
  }, [bigGoals])

  if (!training && week.length === 0 && !step) return null
  const reached = week.filter(isReached).length
  const open = week.filter((g) => !isReached(g))

  return (
    <section className="mb-3 flex flex-col overflow-hidden rounded-3xl bg-surface" aria-label="Fokus" data-today-hub>
      {training && (
        <div className="flex min-h-14 items-center gap-3 border-b border-line px-4 py-2 last:border-0" data-hub="training">
          <button type="button" onClick={() => navigate(paths.training, { replace: true })} className="flex min-w-0 flex-1 items-center gap-3 text-left">
            <span className="text-[24px]" aria-hidden>
              {training.kind === 'next' ? training.workout.emoji : '🏋️'}
            </span>
            <span className="min-w-0 flex-1">
              {training.kind === 'done' && (
                <>
                  <span className="block truncate text-[16px] font-semibold">Heute trainiert: {training.title}</span>
                  <span className="block text-[13px] text-muted">{training.sets} {training.sets === 1 ? 'Satz' : 'Sätze'} · stark 💪</span>
                </>
              )}
              {training.kind === 'next' && (
                <>
                  <span className="block truncate text-[16px] font-semibold">{training.workout.name} ist dran</span>
                  <span className="block text-[13px] text-muted">{training.last ? `zuletzt ${ago(training.last, today)}` : 'noch nie trainiert'}</span>
                </>
              )}
              {training.kind === 'last' && (
                <>
                  <span className="block text-[16px] font-semibold">Training</span>
                  <span className="block text-[13px] text-muted">zuletzt {ago(training.last, today)}</span>
                </>
              )}
            </span>
          </button>
          {training.kind === 'next' ? (
            <button
              type="button"
              onClick={() => {
                tick()
                startWorkout(today, training.workout, [])
                navigate(paths.training, { replace: true })
              }}
              className="h-9 shrink-0 rounded-full bg-accent px-3.5 text-[14px] font-semibold text-accent-ink"
            >
              Starten
            </button>
          ) : (
            <IconChevronRight width={18} height={18} className="shrink-0 text-muted" />
          )}
        </div>
      )}

      {week.length > 0 && (
        <button type="button" onClick={() => navigate(paths.ziele, { replace: true })} className="flex min-h-14 items-center gap-3 border-b border-line px-4 py-2 text-left last:border-0" data-hub="woche">
          <span className="text-[24px]" aria-hidden>
            🎯
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] font-semibold tabular-nums">
              Wochenziele {reached} / {week.length}
              {reached === week.length && ' – alle erreicht 🎉'}
            </span>
            {open.length > 0 && <span className="block truncate text-[13px] text-muted">offen: {open.map((g) => g.title).join(' · ')}</span>}
          </span>
          <IconChevronRight width={18} height={18} className="shrink-0 text-muted" />
        </button>
      )}

      {step && (
        <div className="flex min-h-14 items-center gap-3 px-4 py-2" data-hub="ziel">
          <button
            type="button"
            role="checkbox"
            aria-checked={false}
            aria-label={`${step.task.title} erledigt`}
            onClick={() => {
              tick()
              void setGoalTaskDone(step.goal.id, step.task.id, true).then(() => {
                const p = goalProgress(step.goal)
                if (p.done + 1 === p.total) celebrate()
                showToast(`Erledigt: ${step.task.title}`, step.goal.emoji)
              })
            }}
            className="-m-1 shrink-0 p-1"
          >
            <CheckCircle done={false} color="var(--accent)" size={28} />
          </button>
          <button type="button" onClick={() => navigate(paths.ziel(step.goal.id))} className="flex min-w-0 flex-1 items-center gap-2 text-left">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] text-muted">
                Nächster Schritt · {step.goal.emoji} {step.goal.title}
              </span>
              <span className="block text-[16px] font-semibold leading-snug">{step.task.title}</span>
            </span>
            <IconChevronRight width={18} height={18} className="shrink-0 text-muted" />
          </button>
        </div>
      )}
    </section>
  )
}
