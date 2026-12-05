import { useEffect, useMemo, useRef, useState } from 'react'
import { goBack, navigate, paths } from '../app/router'
import { useExercises, useToday, useWorkoutSets } from '../db/hooks'
import { deleteExercise, updateExercise } from '../db/gymRepo'
import { bestSet, e1rm, EXERCISE_NAME_MAX, EXERCISE_NOTE_MAX, formatNum, formatSet, formatWeight, recordsOf, sessionsOf, volumeOf, type Session } from '../domain/gym'
import { formatDayMonth, formatWeekdayShort } from '../domain/dates'
import { IconChevronLeft } from '../components/icons'
import { confirmDialog } from '../lib/confirm'

/** Eine Übung: Bestwerte, Verlauf als Kurve, alle Trainings */
export function ExerciseScreen({ id }: { id: string }) {
  const exercises = useExercises()
  const sets = useWorkoutSets()
  const today = useToday()
  const [renaming, setRenaming] = useState<string | null>(null)
  const exercise = exercises?.find((e) => e.id === id)
  const sessions = useMemo(() => (sets ? sessionsOf(sets, id) : []), [sets, id])
  const rec = useMemo(() => recordsOf(sessions), [sessions])

  if (!exercises || !sets) return null
  if (!exercise)
    return (
      <div className="px-safe pt-safe py-10 text-center text-muted">
        Diese Übung gibt es nicht mehr.
        <button type="button" onClick={() => navigate(paths.training, { replace: true })} className="mt-4 block h-11 w-full text-accent">
          Zum Training
        </button>
      </div>
    )
  const bw = !!exercise.bodyweight

  async function remove() {
    if (!exercise) return
    if (await confirmDialog({ title: `„${exercise.name}“ löschen?`, message: `Alle ${sessions.reduce((n, s) => n + s.sets.length, 0)} Sätze verschwinden mit.`, confirm: 'Löschen', danger: true })) {
      await deleteExercise(exercise.id)
      goBack(paths.training)
    }
  }

  return (
    <div className="pb-nav">
      <header className="px-safe pt-safe">
        <button type="button" onClick={() => goBack(paths.training)} className="-ml-2 flex h-11 items-center gap-0.5 pr-3 text-[17px] font-medium text-accent">
          <IconChevronLeft width={22} height={22} />
          Training
        </button>
        {renaming === null ? (
          <button type="button" onClick={() => setRenaming(exercise.name)} className="block text-left" aria-label={`${exercise.name} umbenennen`}>
            <h1 className="text-[30px] font-bold leading-tight break-words">{exercise.name}</h1>
          </button>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void updateExercise(exercise.id, { name: renaming }).then(() => setRenaming(null))
            }}
            className="flex gap-2"
          >
            <input autoFocus value={renaming} maxLength={EXERCISE_NAME_MAX} onChange={(e) => setRenaming(e.target.value)} aria-label="Name der Übung" className="h-12 min-w-0 flex-1 rounded-2xl bg-surface px-4 text-[18px] font-semibold outline-none focus:ring-2 focus:ring-accent" />
            <button type="submit" disabled={!renaming.trim()} className="h-12 rounded-2xl bg-accent px-4 text-[16px] font-semibold text-accent-ink disabled:opacity-40">
              OK
            </button>
          </form>
        )}
        <p className="mt-0.5 text-[14px] text-muted">{sessions.length ? `${sessions.length}× trainiert · zuletzt ${formatDayMonth(sessions[0].date)}` : 'Noch nicht trainiert'}</p>
      </header>

      <main className="px-safe mt-4 flex flex-col gap-4">
        <ExerciseNote key={exercise.id} id={exercise.id} note={exercise.note ?? ''} />

        {sessions.length > 0 && (
          <div className="grid grid-cols-2 gap-2" data-records>
            {bw ? (
              <Stat label="Meiste Wdh" value={rec.maxReps ? `${rec.maxReps.reps}` : '–'} sub={rec.maxReps && formatDayMonth(rec.maxReps.date)} />
            ) : (
              <Stat label="Höchstes Gewicht" value={rec.maxWeight ? formatWeight(rec.maxWeight.weight) : '–'} sub={rec.maxWeight && `× ${rec.maxWeight.reps} · ${formatDayMonth(rec.maxWeight.date)}`} />
            )}
            <Stat
              label="Bester Satz"
              value={rec.bestE1rm ? formatSet(rec.bestE1rm, bw) : '–'}
              sub={rec.bestE1rm && (rec.bestE1rm.weight > 0 ? `≈ ${formatNum(Math.round(rec.bestE1rm.value))} kg 1RM · ${formatDayMonth(rec.bestE1rm.date)}` : formatDayMonth(rec.bestE1rm.date))}
            />
            {!bw && <Stat label="Bestes Volumen" value={rec.maxVolume ? `${formatNum(rec.maxVolume.value)} kg` : '–'} sub={rec.maxVolume && formatDayMonth(rec.maxVolume.date)} />}
            <Stat label="Trainings" value={String(rec.sessions)} sub={`${sessions.reduce((n, s) => n + s.sets.length, 0)} Sätze`} />
          </div>
        )}

        {sessions.length >= 2 && <ProgressChart sessions={sessions} bodyweight={bw} />}

        {sessions.length > 0 && (
          <section>
            <h2 className="mb-1 px-1 text-[13px] font-semibold tracking-wide text-muted uppercase">Alle Trainings</h2>
            <ul className="flex flex-col gap-2">
              {sessions.map((s) => {
                const vol = volumeOf(s.sets)
                return (
                  <li key={s.date} className="rounded-2xl bg-surface px-4 py-3" data-session={s.date}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[15px] font-semibold">
                        {s.date === today ? 'Heute' : `${formatWeekdayShort(s.date)}, ${formatDayMonth(s.date)} ${s.date.slice(0, 4)}`}
                      </span>
                      {vol > 0 && <span className="text-[13px] text-muted tabular-nums">{formatNum(vol)} kg</span>}
                    </div>
                    <p className="mt-0.5 text-[15px] tabular-nums">{s.sets.map((x) => formatSet(x, bw)).join(' · ')}</p>
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        <label className="flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-surface px-4">
          <span className="text-[16px]">Mit Körpergewicht (Gewicht = Zusatzgewicht)</span>
          <input type="checkbox" checked={bw} onChange={(e) => void updateExercise(exercise.id, { bodyweight: e.target.checked })} className="size-5 accent-[var(--accent)]" />
        </label>

        <button type="button" onClick={() => void remove()} className="h-12 rounded-2xl text-[16px] font-medium text-danger">
          Übung löschen
        </button>
      </main>
    </div>
  )
}

/** Eigene Notiz zur Übung – speichert beim Tippen (kurz verzögert) und beim Verlassen des Feldes */
function ExerciseNote({ id, note }: { id: string; note: string }) {
  const [text, setText] = useState(note)
  const saved = useRef(note)
  const textRef = useRef(text)
  textRef.current = text

  const save = (v: string) => {
    if (v.trim() === saved.current.trim()) return
    saved.current = v
    void updateExercise(id, { note: v })
  }
  useEffect(() => {
    const t = setTimeout(() => save(text), 700)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])
  // Beim Verlassen der Seite nichts verlieren
  useEffect(
    () => () => save(textRef.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  return (
    <label className="block rounded-2xl bg-surface px-4 py-3">
      <span className="text-[13px] font-semibold tracking-wide text-muted uppercase">📝 Notiz</span>
      <textarea
        value={text}
        maxLength={EXERCISE_NOTE_MAX}
        rows={2}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => save(text)}
        placeholder="z. B. Sitzhöhe 4, enger Griff, Ellbogen eng am Körper"
        aria-label="Notiz zur Übung"
        className="mt-1 block w-full resize-none bg-transparent text-[16px] leading-snug outline-none placeholder:text-muted"
      />
    </label>
  )
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string | null }) {
  return (
    <div className="rounded-2xl bg-surface px-3 py-2.5">
      <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">{label}</p>
      <p className="text-[19px] font-bold tabular-nums">{value}</p>
      {sub && <p className="text-[12px] text-muted">{sub}</p>}
    </div>
  )
}

/** Verlauf: bester Satz je Training (geschätztes Maximum, bei Körpergewicht Wiederholungen) */
function ProgressChart({ sessions, bodyweight }: { sessions: Session[]; bodyweight: boolean }) {
  const points = sessions
    .slice(0, 24)
    .reverse()
    .map((s) => {
      const b = bestSet(s.sets)!
      return { date: s.date, v: bodyweight && b.weight === 0 ? b.reps : e1rm(b.weight, b.reps) }
    })
  const W = 320
  const H = 120
  const pad = 10
  const min = Math.min(...points.map((p) => p.v))
  const max = Math.max(...points.map((p) => p.v))
  const span = max - min || 1
  const x = (i: number) => pad + (i / Math.max(1, points.length - 1)) * (W - 2 * pad)
  const y = (v: number) => H - pad - ((v - min) / span) * (H - 2 * pad)
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')
  const first = points[0]
  const last = points.at(-1)!
  const change = first.v > 0 ? Math.round(((last.v - first.v) / first.v) * 100) : 0
  const unit = bodyweight && sessions[0].sets.every((s) => s.weight === 0) ? 'Wdh' : 'kg'

  return (
    <section className="rounded-3xl bg-surface p-4" aria-label="Verlauf">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[15px] font-semibold">{unit === 'kg' ? 'Kraft (1RM geschätzt)' : 'Wiederholungen'}</h2>
        <span className={`text-[14px] font-semibold tabular-nums ${change > 0 ? 'text-accent' : change < 0 ? 'text-danger' : 'text-muted'}`}>
          {change > 0 ? '+' : ''}
          {change} % seit {formatDayMonth(first.date)}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label={`Von ${formatNum(Math.round(first.v))} auf ${formatNum(Math.round(last.v))} ${unit}`}>
        <path d={line} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <circle key={p.date} cx={x(i)} cy={y(p.v)} r={3.5} fill="var(--surface)" stroke="var(--accent)" strokeWidth={2} />
        ))}
      </svg>
      <div className="mt-1 flex justify-between text-[12px] text-muted tabular-nums">
        <span>
          {formatNum(Math.round(first.v))} {unit}
        </span>
        <span>
          {formatNum(Math.round(last.v))} {unit}
        </span>
      </div>
    </section>
  )
}
