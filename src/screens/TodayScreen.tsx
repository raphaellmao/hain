import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { amountsFor, doneFor, excusedSet, excusesFor, useAmountMap, useDoneMap, useExcuseMap, useHabits, useMeta, useRoutines, useSettings, useTimers, useToday } from '../db/hooks'
import { groupByRoutine } from '../domain/routine'
import { perfectStats } from '../domain/perfect'
import { missedBefore, missedText } from '../domain/missed'
import { RoutineCard } from '../components/RoutineCard'
import { effectiveAmount } from '../domain/goal'
import { excusesInWindow, ownExcuses } from '../domain/excuse'
import { AbsenceBanner } from '../components/AbsenceBanner'
import { openExcuseSheet } from '../lib/excuseSheet'
import { GREETING, useSky } from '../lib/sky'
import { formatLong, type DateStr } from '../domain/dates'
import { isDue } from '../domain/schedule'
import { summarize } from '../domain/summary'
import { changeAmount, toggleDay, toggleTimer } from '../app/actions'
import { navigate, paths } from '../app/router'
import { HabitRow } from '../components/HabitRow'
import { WeekStrip } from '../components/WeekStrip'
import { Fab } from '../components/Fab'
import { DayNote } from '../components/DayNote'
import { MoodPicker } from '../components/MoodPicker'
import { HABIT_TEMPLATES } from '../domain/templates'
import { ReviewCard } from '../components/ReviewCard'
import { TodayTodos } from '../components/TodayTodos'
import { TodayHub } from '../components/TodayHub'
import { Tree } from '../tree/Tree'
import { SettingsButton } from '../components/SettingsButton'

export function TodayScreen() {
  const habits = useHabits()
  const doneMap = useDoneMap()
  const excuseMap = useExcuseMap()
  const amountMap = useAmountMap()
  const timers = useTimers()
  const { dayStartHour } = useSettings()
  const today = useToday()
  const sky = useSky()
  const [selected, setSelected] = useState<DateStr>(today)
  const [showRest, setShowRest] = useState(false)
  const lastBackupAt = useMeta<number>('lastBackupAt')
  const routines = useRoutines()

  // Neuer Tag (z. B. App über Nacht offen) → zurück auf „Heute“
  useEffect(() => setSelected(today), [today])

  // Zustand aller Habits. Der Baum zeigt immer den Stand von *heute*,
  // auch wenn ein vergangener Tag zum Nachtragen ausgewählt ist.
  const items = useMemo(() => {
    if (!habits || !doneMap) return []
    return habits.map((habit) => {
      const done = doneFor(doneMap, habit.id)
      const excuses = excusesFor(excuseMap, habit.id)
      const excused = excusedSet(excuses)
      return { habit, done, excuses, excused, summary: summarize(habit, done, today, excused) }
    })
  }, [habits, doneMap, excuseMap, today])
  const perfect = useMemo(() => perfectStats(items, today), [items, today])

  if (!habits || !doneMap || !routines) return null

  if (habits.length === 0) return <EmptyState today={today} />

  const isToday = selected === today
  const active = items.filter((i) => i.habit.startDate <= selected)
  const due = active.filter((i) => isDue(i.habit, selected))
  const rest = active.filter((i) => !isDue(i.habit, selected))
  // Ausgesetzte Tage zählen weder als offen noch als erledigt
  const isOff = (i: (typeof items)[number], date: DateStr) => i.excused.has(date) && !i.done.has(date)
  const countable = due.filter((i) => !isOff(i, selected))
  const doneCount = countable.filter((i) => i.done.has(selected)).length
  // Sind alle ausgesetzt (z. B. Urlaub), ist nichts erledigt – dann kein Lob
  const allDone = countable.length > 0 && doneCount === countable.length

  const progress = (date: DateStr) => {
    const d = items.filter((i) => isDue(i.habit, date) && !isOff(i, date))
    return d.length === 0 ? null : d.filter((i) => i.done.has(date)).length / d.length
  }

  const row = (i: (typeof items)[number], dimmed = false, next = false) => {
    const goal = i.habit.goal
    const amount = goal ? effectiveAmount(amountsFor(amountMap, i.habit.id).get(selected), i.done.has(selected), goal) : 0
    const running = goal?.kind === 'dauer' && isToday ? timers?.get(i.habit.id) : undefined
    // Nie zweimal aussetzen: nur heute, nur solange noch offen
    const missed =
      isToday && isDue(i.habit, selected) && !i.done.has(selected) && !i.excused.has(selected)
        ? missedBefore(i.habit, i.done, i.excused, selected)
        : null
    const openSheet = () =>
      openExcuseSheet({
        habit: i.habit,
        date: selected,
        today,
        current: i.excuses.get(selected),
        done: i.done.has(selected),
        recent: excusesInWindow(ownExcuses(i.excuses), today),
        showDetails: true,
      })
    // Tippen: abhaken · Menge: eins dazu · Dauer: Timer (für vergangene Tage Minuten im Blatt eintragen)
    const onToggle = !goal
      ? () => toggleDay(i.habit, i.done, selected, today, i.excused)
      : goal.kind === 'menge'
        ? () => changeAmount(i.habit, selected, today, amount, amount + goal.step)
        : isToday
          ? () => toggleTimer(i.habit, running, today, dayStartHour)
          : openSheet
    return (
      <HabitRow
        key={i.habit.id}
        habit={i.habit}
        summary={i.summary}
        done={i.done.has(selected)}
        excuse={i.excuses.get(selected)}
        showWilt={isToday}
        dimmed={dimmed}
        amount={amount}
        timerStart={running}
        next={next}
        missed={missed ? missedText(missed, today) : undefined}
        onToggle={onToggle}
        onMore={openSheet}
      />
    )
  }

  return (
    <div className="pb-nav">
      <header className="px-safe pt-safe">
        <div className="flex items-end justify-between gap-3 pt-2 pb-3">
          <div className="min-w-0">
            <p className="text-[13px] font-semibold tracking-wide text-muted uppercase">
              {isToday ? `${GREETING[sky.phase]} · ${formatLong(today)}` : 'Nachtragen'}
            </p>
            <h1 className={`truncate font-bold leading-tight ${isToday ? 'text-[32px]' : 'text-[26px]'}`}>
              {isToday ? 'Heute' : formatLong(selected)}
            </h1>
          </div>
          <div className="flex items-center gap-1">
            {countable.length > 0 && (
              <span className="text-[15px] font-semibold text-muted tabular-nums">
                {doneCount}/{countable.length}
              </span>
            )}
            <SettingsButton className="-mr-2" />
          </div>
        </div>
        <WeekStrip today={today} selected={selected} progress={progress} onSelect={setSelected} />
      </header>

      <main className="px-safe mt-4">
        {isToday && <AbsenceBanner today={today} />}
        {isToday && <ReviewCard today={today} />}
        {isToday && <TodayTodos today={today} />}
        {isToday && <TodayHub today={today} />}

        <AnimatePresence>
          {allDone && (
            <motion.p
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden text-center text-[15px] text-muted"
            >
              <span className="block pb-3">
                {isToday ? 'Alles erledigt für heute 🌿' : 'An diesem Tag war alles erledigt 🌿'}
                {isToday && perfect.streak >= 2 && (
                  <span className="mt-0.5 block text-[13px] font-semibold text-accent">🔥 {perfect.streak} perfekte Tage in Folge</span>
                )}
              </span>
            </motion.p>
          )}
        </AnimatePresence>

        {due.length > 0 ? (
          <ul className="hlist flex flex-col gap-2.5">
            {groupByRoutine(due, routines).map((e) =>
              e.kind === 'habit' ? (
                row(e.item)
              ) : (
                <RoutineCard
                  key={`r-${e.routine.id}`}
                  routine={e.routine}
                  items={e.items}
                  date={selected}
                  isToday={isToday}
                  dayComplete={allDone}
                  renderRow={(i, next) => row(i as (typeof items)[number], false, next)}
                />
              ),
            )}
          </ul>
        ) : (
          <p className="py-8 text-center text-[15px] text-muted">
            {isToday ? 'Heute ist nichts fällig.' : 'An diesem Tag war nichts fällig.'}
          </p>
        )}

        {rest.length > 0 && (
          <section className="mt-6">
            <button
              type="button"
              onClick={() => setShowRest((v) => !v)}
              className="flex min-h-11 w-full items-center justify-between text-[13px] font-semibold tracking-wide text-muted uppercase"
              aria-expanded={showRest}
            >
              {isToday ? 'Heute nicht fällig' : 'Nicht fällig'} ({rest.length})
              <span className={`transition-transform ${showRest ? 'rotate-90' : ''}`} aria-hidden>
                ›
              </span>
            </button>
            {showRest && <ul className="hlist mt-1 flex flex-col gap-2.5">{rest.map((i) => row(i, true))}</ul>}
          </section>
        )}

        <MoodPicker date={selected} isToday={isToday} />
        <DayNote date={selected} isToday={isToday} />
      </main>

      {needsBackup(habits, lastBackupAt) && (
        <div className="px-safe mt-8">
          <button
            type="button"
            onClick={() => navigate(paths.settings, { replace: true })}
            className="w-full rounded-2xl border border-dashed border-line px-4 py-3 text-left text-[14px] text-muted"
          >
            {lastBackupAt ? 'Dein letztes Backup ist über einen Monat alt.' : 'Du hast noch kein Backup.'}{' '}
            <span className="font-semibold text-accent">Jetzt sichern ›</span>
          </button>
        </div>
      )}

      <Fab onClick={() => navigate(paths.new)} />
    </div>
  )
}

const DAY_MS = 86_400_000

/**
 * Sanfte Backup-Erinnerung: ohne Backup ab 14 Tagen Nutzung, sonst wenn das
 * letzte Backup älter als 30 Tage ist. (undefined = lädt noch → nichts zeigen)
 */
function needsBackup(habits: { createdAt: number }[], lastBackupAt: number | null | undefined): boolean {
  if (lastBackupAt === undefined || habits.length === 0) return false
  if (lastBackupAt) return Date.now() - lastBackupAt > 30 * DAY_MS
  const oldest = Math.min(...habits.map((h) => h.createdAt))
  return Date.now() - oldest > 14 * DAY_MS
}

function EmptyState({ today }: { today: DateStr }) {
  return (
    <div className="px-safe pt-safe pb-nav relative flex min-h-dvh flex-col items-center justify-center text-center">
      <div className="absolute top-[max(env(safe-area-inset-top),8px)] right-2">
        <SettingsButton />
      </div>
      {/* Wer nur To-dos nutzt, soll sie hier trotzdem sehen */}
      <div className="w-full text-left">
        <ReviewCard today={today} />
        <TodayTodos today={today} />
        <TodayHub today={today} />
      </div>
      <div className="size-44">
        <Tree seed={7} color="koralle" g={1.5} className="size-full" />
      </div>
      <h1 className="mt-2 text-2xl font-bold">Dein Hain ist noch leer</h1>
      <p className="mt-2 max-w-xs text-[15px] text-muted">
        Leg eine Gewohnheit an. Jeder erledigte Tag lässt ihren Baum ein Stück wachsen.
      </p>
      <button
        type="button"
        onClick={() => navigate(paths.new)}
        className="mt-6 h-13 rounded-2xl bg-accent px-6 text-[17px] font-semibold text-accent-ink"
      >
        Erste Gewohnheit pflanzen
      </button>
      <p className="mt-8 text-[13px] font-semibold tracking-wide text-muted uppercase">Oder mit einer Vorlage</p>
      <div className="mt-2 flex max-w-sm flex-wrap justify-center gap-2">
        {HABIT_TEMPLATES.slice(0, 6).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => navigate(paths.newFrom(t.id))}
            className="flex h-11 items-center gap-1.5 rounded-full bg-surface px-3.5 text-[15px] font-medium"
          >
            <span aria-hidden>{t.emoji}</span>
            {t.name}
          </button>
        ))}
      </div>
    </div>
  )
}
