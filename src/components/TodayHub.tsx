import { useMemo, type ReactNode } from 'react'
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

const ago = (last: DateStr, today: DateStr) => {
  const d = diffDays(last, today)
  return d === 1 ? 'gestern' : d < 7 ? `vor ${d} Tagen` : d < 14 ? 'vor 1 Woche' : `vor ${Math.floor(d / 7)} Wochen`
}

/**
 * Auf „Heute“: was bei Training und Zielen dran ist – als eine Reihe kleiner
 * Kacheln, damit die Gewohnheiten weiter oben bleiben. Zeigt nur, was es gibt.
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
  const tiles = [training, week.length > 0, step].filter(Boolean).length

  return (
    <section className={`mb-3 grid gap-2 ${tiles === 3 ? 'grid-cols-3' : tiles === 2 ? 'grid-cols-2' : 'grid-cols-1'}`} aria-label="Fokus" data-today-hub>
      {training?.kind === 'next' && (
        <Tile
          hub="training"
          label={`${training.workout.name} starten – ${training.planned ? 'heute laut Plan, ' : ''}zuletzt ${training.last ? ago(training.last, today) : 'noch nie'}`}
          onClick={() => {
            tick()
            startWorkout(today, training.workout, [])
            navigate(paths.training, { replace: true })
          }}
          icon={training.workout.emoji}
          title={training.workout.name}
          sub={training.last ? ago(training.last, today) : 'noch nie'}
          accent={training.planned ? 'Heute dran ›' : 'Starten ›'}
        />
      )}
      {training?.kind === 'done' && (
        <Tile
          hub="training"
          label={`Heute trainiert: ${training.title}, ${training.sets} ${training.sets === 1 ? 'Satz' : 'Sätze'}`}
          onClick={() => navigate(paths.training, { replace: true })}
          icon="✅"
          title={training.title}
          sub={`heute · ${training.sets} ${training.sets === 1 ? 'Satz' : 'Sätze'}`}
        />
      )}
      {training?.kind === 'last' && (
        <Tile hub="training" label={`Training, zuletzt ${ago(training.last, today)}`} onClick={() => navigate(paths.training, { replace: true })} icon="🏋️" title="Training" sub={ago(training.last, today)} />
      )}

      {week.length > 0 && (
        <Tile
          hub="woche"
          label={`Wochenziele ${reached} von ${week.length} erreicht`}
          onClick={() => navigate(paths.ziele, { replace: true })}
          icon={reached === week.length ? '🎉' : '🎯'}
          title={`${reached} / ${week.length}`}
          sub="Wochenziele"
        />
      )}

      {step && (
        <div className="relative" data-hub="ziel">
          <Tile
            hub="ziel-oeffnen"
            label={`Nächster Schritt: ${step.task.title} (${step.goal.title})`}
            onClick={() => navigate(paths.ziel(step.goal.id))}
            icon={step.goal.emoji}
            title={step.task.title}
            sub="Nächster Schritt"
            clampTitle
          />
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
            className="absolute top-1.5 right-1.5 p-1"
          >
            <CheckCircle done={false} color="var(--accent)" size={24} />
          </button>
        </div>
      )}
    </section>
  )
}

/** Eine Kachel: Symbol, kurzer Titel, eine Zeile darunter – alles antippbar */
function Tile({ hub, label, onClick, icon, title, sub, accent, clampTitle }: {
  hub: string
  label: string
  onClick: () => void
  icon: ReactNode
  title: string
  sub: string
  /** Aufforderung unten (z. B. „Starten ›“) statt der grauen Zeile */
  accent?: string
  /** Titel darf zwei Zeilen haben (Aufträge sind länger) */
  clampTitle?: boolean
}) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="flex h-full min-h-24 w-full min-w-0 flex-col items-start rounded-2xl bg-surface p-3 text-left" data-hub={hub}>
      <span className="text-[22px] leading-none" aria-hidden>
        {icon}
      </span>
      <span className={`mt-1.5 w-full text-[15px] leading-tight font-semibold ${clampTitle ? 'line-clamp-2 pr-5' : 'truncate'}`}>{title}</span>
      <span className={`mt-auto w-full truncate pt-0.5 text-[12px] ${accent ? 'font-semibold text-accent' : 'text-muted'}`}>{accent ?? sub}</span>
    </button>
  )
}
