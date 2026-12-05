import { useEffect, useMemo, type ReactNode } from 'react'
import { markReviewSeen, useWeekReview } from '../app/review'
import { goBack, navigate, paths } from '../app/router'
import { useBigGoals, useExercises, useMoodMap, usePeriodGoals, useToday, useWorkouts, useWorkoutSets } from '../db/hooks'
import { tasksDoneIn } from '../domain/bigGoals'
import { formatNum, formatSet, percentChange } from '../domain/gym'
import { amountLabel, goalsIn, isReached } from '../domain/periodGoals'
import { weekTraining } from '../domain/workouts'
import { formatMood, moodEmoji, moodSummary } from '../domain/mood'
import { moveTodosToWeek } from '../db/repo'
import { addDays, formatDayMonth, startOfWeek, WEEKDAYS_MON0, type DateStr } from '../domain/dates'
import { nextReviewWeek, reviewVerdict, weekToReview, type ReviewHabit, type WeekReview } from '../domain/review'
import type { DayState } from '../domain/stats'
import { whenLabel } from '../domain/todos'
import { IconChevronLeft, IconChevronRight } from '../components/icons'
import { WeekBars } from '../components/WeekBars'
import { showToast } from '../lib/toast'
import { openTodoSheet } from '../lib/todoSheet'

const VALID_WEEK = /^\d{4}-\d{2}-\d{2}$/

/** Rückblick auf eine Woche. Ohne Angabe die, die gerade dran ist. */
export function ReviewScreen({ week }: { week?: string }) {
  const today = useToday()
  const current = startOfWeek(today)
  const asked = week && VALID_WEEK.test(week) ? startOfWeek(week) : weekToReview(today)
  const monday = asked > current ? current : asked
  const review = useWeekReview(monday)

  // Wer ihn geöffnet hat, braucht die Karte auf „Heute“ nicht mehr
  useEffect(() => {
    if (monday === weekToReview(today)) markReviewSeen(monday)
  }, [monday, today])

  return (
    <div className="pb-nav">
      <header className="px-safe pt-safe">
        <button
          type="button"
          onClick={() => goBack(paths.erfolge)}
          className="-ml-2 flex h-11 items-center gap-0.5 pr-3 text-[17px] font-medium text-accent"
        >
          <IconChevronLeft width={22} height={22} />
          Zurück
        </button>
        <h1 className="text-[32px] font-bold leading-tight">Wochenrückblick</h1>
        <div className="mt-1 flex items-center justify-between gap-2">
          <p className="text-[15px] font-semibold text-muted tabular-nums">
            {formatDayMonth(monday)} – {formatDayMonth(addDays(monday, 6))}
            {monday === current && today < addDays(monday, 6) && ' (läuft noch)'}
          </p>
          <div className="flex gap-1">
            <WeekButton label="Woche davor" onClick={() => navigate(paths.review(addDays(monday, -7)), { replace: true })}>
              <IconChevronLeft width={20} height={20} />
            </WeekButton>
            <WeekButton label="Woche danach" disabled={monday >= current} onClick={() => navigate(paths.review(addDays(monday, 7)), { replace: true })}>
              <IconChevronRight width={20} height={20} />
            </WeekButton>
          </div>
        </div>
      </header>

      {review && <Content review={review} today={today} />}
    </div>
  )
}

function WeekButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-11 items-center justify-center rounded-xl bg-surface transition-opacity disabled:opacity-30"
    >
      {children}
    </button>
  )
}

function Content({ review, today }: { review: WeekReview; today: DateStr }) {
  const verdict = reviewVerdict(review)

  return (
    <main className="px-safe mt-4 flex flex-col gap-4">
      <section className="rounded-3xl bg-surface p-4">
        <div className="flex items-baseline gap-3">
          <span className="text-[44px] leading-none font-bold tabular-nums">{review.rate === null ? '–' : `${Math.round(review.rate * 100)} %`}</span>
          <span className="min-w-0 text-[15px] leading-snug font-semibold">{verdict.title}</span>
        </div>
        <p className="mt-1.5 text-[14px] leading-snug text-muted tabular-nums">
          {review.done} von {review.due} fälligen Tagen erledigt
          <WeekMood monday={review.monday} />
          {verdict.detail && (
            <>
              <br />
              {verdict.detail}
            </>
          )}
        </p>
        <div className="mt-4">
          <WeekBars key={review.monday} days={review.days} />
        </div>
      </section>

      <div className="grid grid-cols-2 gap-2">
        <Tile
          emoji="🔥"
          value={review.streak ? `${review.streak.days} ${review.streak.days === 1 ? 'Tag' : 'Tage'}` : '–'}
          label={review.streak ? `Längste Serie: ${review.streak.habit.name}` : 'Keine laufende Serie'}
        />
        <Tile emoji="✅" value={String(review.todosDone)} label={review.todosDone === 1 ? 'To-do erledigt' : 'To-dos erledigt'} />
      </div>

      {review.advanced.length > 0 && (
        <section className="rounded-3xl bg-surface p-4">
          <h2 className="text-[13px] font-semibold tracking-wide text-muted uppercase">🌱 Aufgestiegen</h2>
          <ul className="mt-2 flex flex-col gap-1.5">
            {review.advanced.map(({ habit, label }) => (
              <li key={habit.id} className="flex items-baseline justify-between gap-3 text-[15px]">
                <span className="truncate">
                  <span aria-hidden>{habit.emoji}</span> {habit.name}
                </span>
                <span className="shrink-0 text-[14px] text-muted">{label}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <WeekGoals monday={review.monday} />
      <WeekTrainingCard monday={review.monday} />

      {review.habits.length > 0 && <HabitList habits={review.habits} />}

      <LeftOver review={review} today={today} />
    </main>
  )
}

/** Wochenziele der Woche (erreicht oder nicht) und abgehakte Aufträge der großen Ziele */
function WeekGoals({ monday }: { monday: DateStr }) {
  const periodGoals = usePeriodGoals()
  const bigGoals = useBigGoals()
  if (!periodGoals || !bigGoals) return null
  const goals = goalsIn(periodGoals, 'woche', monday)
  const tasks = tasksDoneIn(bigGoals, monday, addDays(monday, 6))
  if (goals.length === 0 && tasks.length === 0) return null
  const reached = goals.filter(isReached).length

  return (
    <section className="rounded-3xl bg-surface p-4" data-review="ziele">
      <h2 className="text-[13px] font-semibold tracking-wide text-muted uppercase">
        🎯 Ziele der Woche{goals.length > 0 && ` · ${reached} von ${goals.length} erreicht`}
      </h2>
      {goals.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1.5">
          {goals.map((g) => (
            <li key={g.id} className="flex items-baseline justify-between gap-3 text-[15px]">
              <span className={`truncate ${isReached(g) ? '' : 'text-muted'}`}>
                <span aria-hidden>{isReached(g) ? '✅' : '◻️'}</span> {g.title}
              </span>
              {g.target !== undefined && <span className="shrink-0 text-[14px] text-muted tabular-nums">{amountLabel(g)}</span>}
            </li>
          ))}
        </ul>
      )}
      {tasks.length > 0 && (
        <>
          <p className="mt-3 text-[14px] font-semibold">
            {tasks.length} {tasks.length === 1 ? 'Auftrag' : 'Aufträge'} für große Ziele erledigt
          </p>
          <ul className="mt-1 flex flex-col gap-1">
            {tasks.slice(0, 6).map(({ goal, task }) => (
              <li key={task.id} className="truncate text-[14px] text-muted">
                <span aria-hidden>{goal.emoji}</span> {task.title}
              </li>
            ))}
            {tasks.length > 6 && <li className="text-[14px] text-muted">… und {tasks.length - 6} weitere</li>}
          </ul>
        </>
      )}
    </section>
  )
}

/** Training der Woche: Tage, Volumen gegen die Vorwoche, Workouts, neue Bestwerte */
function WeekTrainingCard({ monday }: { monday: DateStr }) {
  const sets = useWorkoutSets()
  const exercises = useExercises()
  const workouts = useWorkouts()
  const t = useMemo(() => (sets && exercises && workouts ? weekTraining(sets, exercises, workouts, monday) : null), [sets, exercises, workouts, monday])
  if (!t || (t.days === 0 && t.prevDays === 0)) return null
  const change = t.prevVolume > 0 && t.volume > 0 ? percentChange(t.volume, t.prevVolume) : null

  return (
    <section className="rounded-3xl bg-surface p-4" data-review="training">
      <h2 className="text-[13px] font-semibold tracking-wide text-muted uppercase">🏋️ Training</h2>
      {t.days === 0 ? (
        <p className="mt-1.5 text-[15px] text-muted">Diese Woche kein Training – in der Woche davor {t.prevDays === 1 ? 'ein Tag' : `${t.prevDays} Tage`}.</p>
      ) : (
        <>
          <p className="mt-1.5 text-[22px] leading-tight font-bold tabular-nums">
            {t.days} {t.days === 1 ? 'Tag' : 'Tage'} · {t.sets} Sätze
          </p>
          <p className="text-[14px] text-muted tabular-nums">
            {t.volume > 0 && `${formatNum(t.volume)} kg bewegt`}
            {change !== null && (
              <span className={change > 0 ? 'text-accent' : change < 0 ? 'text-danger' : ''}>
                {' '}
                ({change > 0 ? '+' : change < 0 ? '−' : '±'}
                {Math.abs(change)} % zur Vorwoche)
              </span>
            )}
            {t.volume === 0 && `Vorwoche: ${t.prevDays} ${t.prevDays === 1 ? 'Tag' : 'Tage'}`}
          </p>
          {t.workouts.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {t.workouts.map(({ workout, days }) => (
                <span key={workout.id} className="rounded-full bg-surface-2 px-3 py-1 text-[14px]">
                  {workout.emoji} {workout.name}
                  {days > 1 && <span className="text-muted"> ×{days}</span>}
                </span>
              ))}
            </div>
          )}
          {t.records.length > 0 && (
            <>
              <p className="mt-3 text-[14px] font-semibold">
                🏆 {t.records.length} {t.records.length === 1 ? 'neuer Bestwert' : 'neue Bestwerte'}
              </p>
              <ul className="mt-1 flex flex-col gap-1">
                {t.records.map(({ exercise, set }) => (
                  <li key={exercise.id} className="flex justify-between gap-3 text-[14px]">
                    <span className="truncate">{exercise.name}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{formatSet(set, exercise.bodyweight)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  )
}

/** Stimmung der Woche, falls bewertet */
function WeekMood({ monday }: { monday: DateStr }) {
  const moods = useMoodMap()
  if (!moods) return null
  const s = moodSummary(moods, monday, addDays(monday, 6))
  if (s.average === null) return null
  return (
    <>
      <br />
      Stimmung Ø {formatMood(s.average)} {moodEmoji(s.average)} ({s.count} {s.count === 1 ? 'Tag' : 'Tage'} bewertet)
    </>
  )
}

function Tile({ emoji, value, label }: { emoji: string; value: string; label: string }) {
  return (
    <div className="rounded-3xl bg-surface p-4">
      <span className="text-[22px] leading-none" aria-hidden>
        {emoji}
      </span>
      <p className="mt-1 text-[22px] leading-tight font-bold tabular-nums">{value}</p>
      <p className="text-[13px] leading-snug break-words text-muted">{label}</p>
    </div>
  )
}

function HabitList({ habits }: { habits: ReviewHabit[] }) {
  return (
    <section className="rounded-3xl bg-surface p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[13px] font-semibold tracking-wide text-muted uppercase">Gewohnheiten</h2>
        <div className="flex gap-[3px] text-[11px] text-muted" aria-hidden>
          {WEEKDAYS_MON0.map((d) => (
            <span key={d} className="w-4 text-center">
              {d[0]}
            </span>
          ))}
        </div>
      </div>
      <ul className="mt-2 flex flex-col gap-2.5">
        {habits.map((h) => (
          <li key={h.habit.id}>
            <button type="button" onClick={() => navigate(paths.habit(h.habit.id))} className="flex w-full items-center justify-between gap-2 text-left">
              <span className="min-w-0">
                <span className="block truncate text-[15px] leading-tight">
                  <span aria-hidden>{h.habit.emoji}</span> {h.habit.name}
                </span>
                <span className="text-[12px] text-muted tabular-nums">{h.due === 0 ? 'nichts fällig' : `${h.done} von ${h.due}`}</span>
              </span>
              <span className="flex shrink-0 gap-[3px]" role="img" aria-label={h.days.map((d, i) => `${WEEKDAYS_MON0[i]} ${STATE_NAMES[d]}`).join(', ')}>
                {h.days.map((d, i) => (
                  <DayDot key={i} state={d} />
                ))}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-muted" aria-hidden>
        <Legend state="done" text="erledigt" />
        <Legend state="missed" text="verpasst" />
        <Legend state="excused" text="ausgesetzt" />
        <Legend state="rest" text="nicht fällig" />
      </p>
    </section>
  )
}

const STATE_NAMES: Record<DayState, string> = {
  done: 'erledigt',
  missed: 'verpasst',
  open: 'noch offen',
  rest: 'nicht fällig',
  excused: 'ausgesetzt',
  before: 'noch nicht begonnen',
  future: 'kommt noch',
}

function Legend({ state, text }: { state: DayState; text: string }) {
  return (
    <span className="flex items-center gap-1">
      <DayDot state={state} />
      {text}
    </span>
  )
}

/** Jeder Zustand hat seine eigene Form, Farbe allein reicht nicht. */
function DayDot({ state }: { state: DayState }) {
  const base = 'flex size-4 shrink-0 items-center justify-center'
  if (state === 'done') {
    return (
      <span className={base}>
        <span className="flex size-3.5 items-center justify-center rounded-full bg-accent text-[9px] leading-none font-bold text-accent-ink">✓</span>
      </span>
    )
  }
  if (state === 'missed') {
    return (
      <span className={base}>
        <span className="size-3.5 rounded-full border-2 border-warn" />
      </span>
    )
  }
  if (state === 'open') {
    return (
      <span className={base}>
        <span className="size-3.5 rounded-full border-2 border-dashed border-muted" />
      </span>
    )
  }
  if (state === 'excused') {
    return (
      <span className={base}>
        <span className="h-0.5 w-2.5 rounded-full bg-muted" />
      </span>
    )
  }
  return (
    <span className={base}>
      <span className={`size-1 rounded-full ${state === 'rest' ? 'bg-muted' : 'bg-line'}`} />
    </span>
  )
}

function LeftOver({ review, today }: { review: WeekReview; today: DateStr }) {
  if (review.leftOver.length === 0) return null
  const target = nextReviewWeek(review.monday, today)
  const label = target === startOfWeek(today) ? 'Alle in diese Woche legen' : 'Alle in die neue Woche legen'

  return (
    <section className="rounded-3xl bg-surface p-4">
      <h2 className="text-[13px] font-semibold tracking-wide text-muted uppercase">Noch offen ({review.leftOver.length})</h2>
      <ul className="mt-1">
        {review.leftOver.map((t) => (
          <li key={t.id}>
            <button type="button" onClick={() => openTodoSheet({ todo: t })} className="flex min-h-11 w-full items-baseline justify-between gap-3 py-1.5 text-left text-[15px]">
              <span className="min-w-0 break-words">{t.title}</span>
              <span className="shrink-0 text-[13px] text-muted">{whenLabel(t, today)}</span>
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => {
          const n = review.leftOver.length
          void moveTodosToWeek(review.leftOver, target).then(() =>
            showToast(`${n} ${n === 1 ? 'To-do' : 'To-dos'} ${target === startOfWeek(today) ? 'in diese Woche' : 'in die neue Woche'} gelegt`, '📅'),
          )
        }}
        className="mt-2 h-12 w-full rounded-2xl bg-accent text-[16px] font-semibold text-accent-ink"
      >
        {label}
      </button>
    </section>
  )
}
