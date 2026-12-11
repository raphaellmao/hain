import { useMemo, useState } from 'react'
import { navigate, paths } from '../app/router'
import { useExercises, useToday, useWorkouts, useWorkoutSets } from '../db/hooks'
import { addDays, formatDayMonth, formatLong, formatWeekdayShort, type DateStr } from '../domain/dates'
import { bestSet, formatNum, formatSet, sessionsOf, volumeOf, type Session } from '../domain/gym'
import { dayGroups, dayTitle, lastWorkoutDate, planLabel, plannedOn } from '../domain/workouts'
import { addPending, pendingFor, removePending, startWorkout, usePendingVersion } from '../lib/trainingPending'
import type { Exercise, Workout, WorkoutSet } from '../domain/types'
import { ExerciseCard } from '../components/ExerciseCard'
import { ExercisePickerSheet } from '../components/ExercisePickerSheet'
import { WorkoutSheet } from '../components/WorkoutSheet'
import { BodyWeightCard } from '../components/BodyWeightCard'
import { SheetLayer } from '../components/SheetLayer'
import { IconChevronLeft, IconChevronRight, IconPlus } from '../components/icons'
import { tick } from '../lib/haptics'

const sectionTitle = 'mb-1 px-1 text-[13px] font-semibold tracking-wide text-muted uppercase'

/** Trainingstagebuch: Workouts mit ihren Übungen, letzte Trainings, alle Übungen */
export function TrainingScreen() {
  const today = useToday()
  const exercises = useExercises()
  const sets = useWorkoutSets()
  const workouts = useWorkouts()
  const [day, setDay] = useState<DateStr>(today)
  // Neuer Tag (App über Nacht im Speicher) → zurück auf heute, sonst landen die Sätze auf gestern
  const [shownToday, setShownToday] = useState(today)
  if (shownToday !== today) {
    setShownToday(today)
    setDay(today)
  }
  /** Übungsauswahl offen – optional für ein bestimmtes Workout */
  const [picking, setPicking] = useState<{ workoutId?: string } | null>(null)
  /** Workout-Blatt offen: neu (ohne workout) oder bearbeiten */
  const [editing, setEditing] = useState<{ workout?: Workout } | null>(null)
  // Zähler für die noch leeren Übungen (die liegen außerhalb von React, auch „Heute“ kann welche anlegen)
  const pendingRev = usePendingVersion()

  const byExercise = useMemo(() => {
    const m = new Map<string, Session[]>()
    if (sets && exercises) for (const e of exercises) m.set(e.id, sessionsOf(sets, e.id))
    return m
  }, [sets, exercises])

  const daySets = useMemo(() => (sets ?? []).filter((s) => s.date === day), [sets, day])
  const groups = useMemo(
    () => (exercises && workouts ? dayGroups(daySets, pendingFor(day), workouts, exercises) : []),
    // pendingRev: neu berechnen, wenn eine Übung dazukam oder wegfiel
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [daySets, exercises, workouts, day, pendingRev],
  )
  const pastDays = useMemo(() => recentSessions(sets ?? [], exercises ?? [], workouts ?? [], day), [sets, exercises, workouts, day])

  if (!sets || !exercises || !workouts) return null

  const dayIds = groups.flatMap((g) => g.exercises.map((e) => e.id))
  const started = new Set(groups.flatMap((g) => (g.workout ? [g.workout.id] : [])))
  // laut Wochenplan heute dran → nach oben
  const plannedToday = new Set(plannedOn(workouts, day).map((w) => w.id))
  const toStart = workouts.filter((w) => !started.has(w.id)).sort((a, b) => Number(plannedToday.has(b.id)) - Number(plannedToday.has(a.id)))
  const hasHeadings = groups.some((g) => g.workout)

  function start(w: Workout) {
    tick()
    startWorkout(day, w, dayIds)
  }
  /** Übungen eines begonnenen Workouts, die heute (noch) fehlen – z. B. nachdem iOS die App beendet hat */
  const missingOf = (w: Workout) => w.exerciseIds.filter((id) => !dayIds.includes(id) && exercises.some((e) => e.id === id))

  const isToday = day === today
  const volume = volumeOf(daySets)
  const trained = new Set(daySets.map((s) => s.exerciseId)).size
  const inWorkout = new Set(workouts.flatMap((w) => w.exerciseIds))
  const loose = exercises.filter((e) => !inWorkout.has(e.id))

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
            {trained} {trained === 1 ? 'Übung' : 'Übungen'} · {daySets.length} {daySets.length === 1 ? 'Satz' : 'Sätze'}
            {volume > 0 && ` · ${formatNum(volume)} kg bewegt`}
          </p>
        )}

        {groups.map((g) => (
          <section key={g.workout?.id ?? 'einzeln'} className="flex flex-col gap-3" data-workout-group={g.workout?.name ?? ''} aria-label={g.workout ? `Workout ${g.workout.name}` : 'Einzelne Übungen'}>
            {(g.workout || hasHeadings) && (
              <div className="mt-1 flex items-center justify-between gap-2 px-1">
                <h2 className="min-w-0 truncate text-[22px] font-bold">
                  {g.workout ? (
                    <>
                      <span aria-hidden className="mr-1.5">
                        {g.workout.emoji}
                      </span>
                      {g.workout.name}
                    </>
                  ) : (
                    'Einzelne Übungen'
                  )}
                </h2>
                {g.workout && (
                  <span className="shrink-0 text-[13px] text-muted tabular-nums">
                    {g.exercises.filter((e) => daySets.some((s) => s.exerciseId === e.id)).length} / {g.exercises.length + missingOf(g.workout).length} Übungen
                  </span>
                )}
              </div>
            )}
            {g.exercises.map((e) => (
              <ExerciseCard
                key={`${e.id}-${day}`}
                exercise={e}
                day={day}
                today={today}
                sessions={byExercise.get(e.id) ?? []}
                workoutId={g.workout?.id}
                onRemove={() => removePending(day, e.id)}
              />
            ))}
            {g.workout && (
              <div className="flex flex-wrap justify-center gap-x-4">
                {missingOf(g.workout).length > 0 && (
                  <button type="button" onClick={() => start(g.workout!)} className="flex h-11 items-center gap-1.5 text-[15px] font-medium text-accent" data-missing={missingOf(g.workout).length}>
                    <IconPlus width={18} height={18} />
                    Fehlende Übungen ({missingOf(g.workout).length})
                  </button>
                )}
                <button type="button" onClick={() => setPicking({ workoutId: g.workout!.id })} className="flex h-11 items-center gap-1.5 text-[15px] font-medium text-accent">
                  <IconPlus width={18} height={18} />
                  Übung zu {g.workout.name}
                </button>
              </div>
            )}
          </section>
        ))}

        {toStart.length > 0 && (
          <section className={groups.length ? 'mt-2' : ''} aria-label="Workout starten">
            <h2 className={sectionTitle}>{groups.length ? 'Noch ein Workout' : 'Workout starten'}</h2>
            <ul className="flex flex-col gap-2">
              {toStart.map((w) => {
                const names = w.exerciseIds.map((id) => exercises.find((e) => e.id === id)?.name).filter(Boolean)
                const last = lastWorkoutDate(sets, w.id, day)
                return (
                  <li key={w.id} className="flex items-stretch overflow-hidden rounded-2xl bg-surface" data-workout={w.name}>
                    <button type="button" onClick={() => start(w)} disabled={names.length === 0} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left disabled:opacity-50" aria-label={`${w.name} starten`}>
                      <span className="text-[28px]" aria-hidden>
                        {w.emoji}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[17px] font-semibold">{w.name}</span>
                        <span className="block truncate text-[13px] text-muted">{names.length ? names.join(' · ') : 'noch keine Übungen'}</span>
                        <span className="block text-[12px] text-muted">
                          {plannedToday.has(w.id) && <span className="font-semibold text-accent">📅 heute dran · </span>}
                          {last ? `zuletzt ${formatWeekdayShort(last)}, ${formatDayMonth(last)}` : 'noch nie trainiert'}
                          {w.days?.length ? ` · ${planLabel(w.days)}` : ''}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-full bg-accent px-3 py-1.5 text-[14px] font-semibold text-accent-ink">Starten</span>
                    </button>
                    <button type="button" onClick={() => setEditing({ workout: w })} aria-label={`${w.name} bearbeiten`} className="flex w-11 shrink-0 items-center justify-center border-l border-line text-[18px] text-muted">
                      ✎
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        {workouts.length === 0 && (
          <div className="rounded-3xl bg-surface p-4">
            <p className="text-[16px] font-semibold">Teil dein Training in Workouts ein</p>
            <p className="mt-1 text-[14px] leading-snug text-muted">
              Zum Beispiel „💪 Arme“ mit deinen vier Übungen oder „🛡️ Brust“. Dann holst du mit einem Tipp alle Übungen ins Training – mit Überschrift.
            </p>
            <button type="button" onClick={() => setEditing({})} className="mt-3 h-12 w-full rounded-2xl bg-accent text-[16px] font-semibold text-accent-ink">
              Workout anlegen
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setPicking({})}
          className={`flex items-center justify-center gap-2 rounded-3xl text-[16px] font-semibold ${groups.length || workouts.length ? 'h-14 border border-dashed border-line text-accent' : 'h-16 bg-accent text-accent-ink'}`}
        >
          <IconPlus width={22} height={22} />
          {workouts.length ? 'Einzelne Übung hinzufügen' : 'Übung hinzufügen'}
        </button>

        {groups.length === 0 && exercises.length === 0 && (
          <p className="px-1 text-[14px] leading-snug text-muted">
            Trag jeden Satz mit Gewicht und Wiederholungen ein. Beim nächsten Mal siehst du sofort, was du letztes Mal gedrückt hast – und ob du stärker geworden bist.
          </p>
        )}

        {isToday && (
          <div className="mt-3">
            <BodyWeightCard today={today} />
          </div>
        )}

        {pastDays.length > 0 && (
          <section className="mt-3">
            <h2 className={sectionTitle}>Letzte Trainings</h2>
            <ul className="flex flex-col gap-2">
              {pastDays.map((p) => (
                <li key={p.date}>
                  <button type="button" onClick={() => setDay(p.date)} className="flex w-full items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-left">
                    <span className="w-14 shrink-0 text-center">
                      <span className="block text-[12px] font-semibold text-muted uppercase">{formatWeekdayShort(p.date)}</span>
                      <span className="block text-[15px] font-semibold">{formatDayMonth(p.date)}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px]">{p.title.join(', ')}</span>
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

        {(workouts.length > 0 || exercises.length > 0) && (
          <section className="mt-3 flex flex-col gap-3" aria-label="Deine Workouts und Übungen">
            <div className="flex items-baseline justify-between px-1">
              <h2 className="text-[13px] font-semibold tracking-wide text-muted uppercase">{workouts.length ? 'Deine Workouts' : 'Deine Übungen'}</h2>
              <button type="button" onClick={() => setEditing({})} className="text-[15px] font-medium text-accent">
                + Neues Workout
              </button>
            </div>
            {workouts.map((w) => (
              <ExerciseList
                key={w.id}
                title={`${w.emoji} ${w.name}`}
                exercises={w.exerciseIds.map((id) => exercises.find((e) => e.id === id)).filter((e): e is Exercise => !!e)}
                sessions={byExercise}
                onEdit={() => setEditing({ workout: w })}
                editLabel={`${w.name} bearbeiten`}
              />
            ))}
            {loose.length > 0 && <ExerciseList title={workouts.length ? 'Ohne Workout' : null} exercises={loose} sessions={byExercise} />}
          </section>
        )}
      </main>

      <SheetLayer>
        {picking && (
          <ExercisePickerSheet
            key="pick"
            exercises={exercises}
            sessions={byExercise}
            exclude={dayIds}
            onPick={(id) => {
              addPending(day, [{ id, workoutId: picking.workoutId }])
              setPicking(null)
            }}
            onClose={() => setPicking(null)}
          />
        )}
        {editing && <WorkoutSheet key="workout" workout={editing.workout} exercises={exercises} onClose={() => setEditing(null)} />}
      </SheetLayer>
    </div>
  )
}

/** Übungen einer Gruppe als Liste – jede führt zu ihrem Verlauf */
function ExerciseList({ title, exercises, sessions, onEdit, editLabel }: {
  title: string | null
  exercises: Exercise[]
  sessions: Map<string, Session[]>
  onEdit?: () => void
  editLabel?: string
}) {
  return (
    <div data-exercise-list={title ?? ''}>
      {(title || onEdit) && (
        <div className="mb-1 flex items-center justify-between gap-2 px-1">
          <h3 className="min-w-0 truncate text-[17px] font-semibold">{title}</h3>
          {onEdit && (
            <button type="button" onClick={onEdit} aria-label={editLabel} className="h-8 shrink-0 text-[14px] font-medium text-accent">
              Bearbeiten
            </button>
          )}
        </div>
      )}
      {exercises.length > 0 ? (
        <ul className="flex flex-col overflow-hidden rounded-2xl bg-surface">
          {exercises.map((e) => {
            const s = sessions.get(e.id) ?? []
            const best = bestSet(s.flatMap((x) => x.sets))
            return (
              <li key={e.id} className="border-b border-line last:border-0">
                <button type="button" onClick={() => navigate(paths.uebung(e.id))} className="flex min-h-13 w-full items-center gap-3 px-4 py-2 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[16px]">{e.name}</span>
                    <span className="block text-[13px] text-muted">
                      {s.length ? `${s.length}× trainiert · zuletzt ${formatDayMonth(s[0].date)}${best ? ` · bester Satz ${formatSet(best, e.bodyweight)}` : ''}` : 'noch nicht trainiert'}
                    </span>
                  </span>
                  <IconChevronRight width={18} height={18} className="shrink-0 text-muted" />
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="rounded-2xl bg-surface px-4 py-3 text-[14px] text-muted">Noch keine Übungen</p>
      )}
    </div>
  )
}

function recentSessions(sets: WorkoutSet[], exercises: Exercise[], workouts: Workout[], skip: DateStr) {
  const by = new Map<DateStr, WorkoutSet[]>()
  for (const s of sets) if (s.date !== skip) by.set(s.date, [...(by.get(s.date) ?? []), s])
  return [...by.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 8)
    .map(([date, list]) => ({ date, sets: list.length, volume: volumeOf(list), title: dayTitle(list, workouts, exercises) }))
}
