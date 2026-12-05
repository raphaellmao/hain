import { useMemo, useState } from 'react'
import { navigate, paths } from '../app/router'
import { useExercises, useToday, useWorkoutSets } from '../db/hooks'
import { addDays, formatDayMonth, formatLong, formatWeekdayShort, type DateStr } from '../domain/dates'
import { bestSet, formatNum, formatSet, sessionsOf, volumeOf, type Session } from '../domain/gym'
import type { Exercise, WorkoutSet } from '../domain/types'
import { ExerciseCard } from '../components/ExerciseCard'
import { ExercisePickerSheet } from '../components/ExercisePickerSheet'
import { SheetLayer } from '../components/SheetLayer'
import { IconChevronLeft, IconChevronRight, IconPlus } from '../components/icons'

/** Übungen, die an einem Tag dazugenommen, aber noch ohne Satz sind – bleibt beim Reiterwechsel erhalten */
const pending = new Map<DateStr, string[]>()

/** Trainingstagebuch: heutiges Training, letzte Trainings, alle Übungen */
export function TrainingScreen() {
  const today = useToday()
  const exercises = useExercises()
  const sets = useWorkoutSets()
  const [day, setDay] = useState<DateStr>(today)
  const [picking, setPicking] = useState(false)
  // Zähler für die noch leeren Übungen (die liegen außerhalb von React)
  const [pendingRev, setPendingRev] = useState(0)

  const byExercise = useMemo(() => {
    const m = new Map<string, Session[]>()
    if (sets && exercises) for (const e of exercises) m.set(e.id, sessionsOf(sets, e.id))
    return m
  }, [sets, exercises])

  // Übungen des Tages: in der Reihenfolge des ersten Satzes, dann die noch leeren
  const dayExercises = useMemo(() => {
    if (!sets || !exercises) return []
    const first = new Map<string, number>()
    for (const s of sets) if (s.date === day) first.set(s.exerciseId, Math.min(first.get(s.exerciseId) ?? Infinity, s.createdAt))
    const withSets = [...first.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id)
    const ids = [...withSets, ...(pending.get(day) ?? []).filter((id) => !first.has(id))]
    return ids.map((id) => exercises.find((e) => e.id === id)).filter((e): e is Exercise => !!e)
    // pendingRev: neu berechnen, wenn eine Übung dazukam
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sets, exercises, day, pendingRev])

  const daySets = useMemo(() => (sets ?? []).filter((s) => s.date === day), [sets, day])
  const pastDays = useMemo(() => recentSessions(sets ?? [], exercises ?? [], day), [sets, exercises, day])

  if (!sets || !exercises) return null

  function add(id: string) {
    pending.set(day, [...(pending.get(day) ?? []).filter((x) => x !== id), id])
    setPendingRev((n) => n + 1)
    setPicking(false)
  }

  const isToday = day === today
  const volume = volumeOf(daySets)

  return (
    <div className="pb-nav">
      <header className="px-safe pt-safe">
        <div className="pt-2 pb-2">
          <p className="text-[13px] font-semibold tracking-wide text-muted uppercase">{isToday ? formatLong(today) : 'Nachtragen'}</p>
          <h1 className="text-[32px] font-bold leading-tight">Training</h1>
        </div>
        <div className="flex items-center justify-between rounded-2xl bg-surface p-1">
          <button type="button" onClick={() => setDay(addDays(day, -1))} aria-label="Tag davor" className="flex size-10 items-center justify-center rounded-xl text-accent">
            <IconChevronLeft width={22} height={22} />
          </button>
          <button type="button" onClick={() => setDay(today)} className="h-10 min-w-0 flex-1 truncate text-[15px] font-semibold">
            {isToday ? 'Heute' : formatLong(day)}
          </button>
          <button type="button" onClick={() => setDay(addDays(day, 1))} disabled={isToday} aria-label="Tag danach" className="flex size-10 items-center justify-center rounded-xl text-accent disabled:opacity-25">
            <IconChevronRight width={22} height={22} />
          </button>
        </div>
      </header>

      <main className="px-safe mt-4 flex flex-col gap-3">
        {daySets.length > 0 && (
          <p className="px-1 text-[14px] text-muted" data-day-summary>
            {dayExercises.length} {dayExercises.length === 1 ? 'Übung' : 'Übungen'} · {daySets.length} {daySets.length === 1 ? 'Satz' : 'Sätze'}
            {volume > 0 && ` · ${formatNum(volume)} kg bewegt`}
          </p>
        )}

        {dayExercises.map((e) => (
          <ExerciseCard key={`${e.id}-${day}`} exercise={e} day={day} today={today} sessions={byExercise.get(e.id) ?? []} />
        ))}

        <button
          type="button"
          onClick={() => setPicking(true)}
          className={`flex items-center justify-center gap-2 rounded-3xl text-[16px] font-semibold ${dayExercises.length ? 'h-14 border border-dashed border-line text-accent' : 'h-16 bg-accent text-accent-ink'}`}
        >
          <IconPlus width={22} height={22} />
          Übung hinzufügen
        </button>

        {dayExercises.length === 0 && exercises.length === 0 && (
          <p className="px-1 text-[14px] leading-snug text-muted">
            Trag jeden Satz mit Gewicht und Wiederholungen ein. Beim nächsten Mal siehst du sofort, was du letztes Mal gedrückt hast – und ob du stärker geworden bist.
          </p>
        )}

        {pastDays.length > 0 && (
          <section className="mt-3">
            <h2 className="mb-1 px-1 text-[13px] font-semibold tracking-wide text-muted uppercase">Letzte Trainings</h2>
            <ul className="flex flex-col gap-2">
              {pastDays.map((p) => (
                <li key={p.date}>
                  <button type="button" onClick={() => setDay(p.date)} className="flex w-full items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-left">
                    <span className="w-14 shrink-0 text-center">
                      <span className="block text-[12px] font-semibold text-muted uppercase">{formatWeekdayShort(p.date)}</span>
                      <span className="block text-[15px] font-semibold">{formatDayMonth(p.date)}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px]">{p.names.join(', ')}</span>
                      <span className="block text-[13px] text-muted">
                        {p.sets} Sätze{p.volume > 0 && ` · ${formatNum(p.volume)} kg`}
                      </span>
                    </span>
                    <IconChevronRight width={18} height={18} className="shrink-0 text-muted" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {exercises.length > 0 && (
          <section className="mt-3">
            <h2 className="mb-1 px-1 text-[13px] font-semibold tracking-wide text-muted uppercase">Deine Übungen</h2>
            <ul className="flex flex-col overflow-hidden rounded-2xl bg-surface">
              {exercises.map((e) => {
                const sessions = byExercise.get(e.id) ?? []
                const best = bestSet(sessions.flatMap((s) => s.sets))
                return (
                  <li key={e.id} className="border-b border-line last:border-0">
                    <button type="button" onClick={() => navigate(paths.uebung(e.id))} className="flex min-h-13 w-full items-center gap-3 px-4 py-2 text-left">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[16px]">{e.name}</span>
                        <span className="block text-[13px] text-muted">
                          {sessions.length
                            ? `${sessions.length}× trainiert · zuletzt ${formatDayMonth(sessions[0].date)}${best ? ` · bester Satz ${formatSet(best, e.bodyweight)}` : ''}`
                            : 'noch nicht trainiert'}
                        </span>
                      </span>
                      <IconChevronRight width={18} height={18} className="shrink-0 text-muted" />
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </main>

      <SheetLayer>
        {picking && <ExercisePickerSheet key="pick" exercises={exercises} sessions={byExercise} exclude={dayExercises.map((e) => e.id)} onPick={add} onClose={() => setPicking(false)} />}
      </SheetLayer>
    </div>
  )
}

function recentSessions(sets: WorkoutSet[], exercises: Exercise[], skip: DateStr) {
  const by = new Map<DateStr, WorkoutSet[]>()
  for (const s of sets) if (s.date !== skip) by.set(s.date, [...(by.get(s.date) ?? []), s])
  const name = new Map(exercises.map((e) => [e.id, e.name]))
  return [...by.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 8)
    .map(([date, list]) => ({
      date,
      sets: list.length,
      volume: volumeOf(list),
      names: [...new Set(list.sort((a, b) => a.createdAt - b.createdAt).map((s) => name.get(s.exerciseId)).filter((n): n is string => !!n))],
    }))
}
