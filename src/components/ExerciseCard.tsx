import { Fragment, useEffect, useMemo, useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { navigate, paths } from '../app/router'
import { addSet, deleteSet, updateSet } from '../db/gymRepo'
import {
  compareSessions,
  compareTarget,
  deltaTo,
  formatNum,
  formatSet,
  isRecord,
  MAX_REPS,
  parseWeight,
  percentChange,
  previousSession,
  progressionFor,
  signed,
  suggestSet,
  WEIGHT_STEP,
  BAR_KG,
  platesFor,
  type Session,
} from '../domain/gym'
import { BottomSheet } from './BottomSheet'
import { SheetLayer } from './SheetLayer'
import { formatDayMonth, formatWeekdayShort, type DateStr } from '../domain/dates'
import type { Exercise, WorkoutSet } from '../domain/types'
import { IconChevronRight } from './icons'
import { celebrate, tick } from '../lib/haptics'
import { showToast } from '../lib/toast'
import { restTimer } from '../lib/restTimer'
import { primeAudio } from '../lib/beep'
import { cheerAutoGoals } from '../app/autoGoals'
import { useSettings } from '../db/hooks'

const dayLabel = (d: DateStr, today: DateStr) => (d === today ? 'heute' : `${formatWeekdayShort(d)}, ${formatDayMonth(d)}`)

/**
 * Eine Übung an einem Trainingstag: was letztes Mal ging, die Sätze von heute
 * mit dem Vergleich Satz für Satz, und die Eingabe für den nächsten Satz.
 */
export function ExerciseCard({ exercise, day, today, sessions, workoutId, onRemove }: {
  exercise: Exercise
  day: DateStr
  today: DateStr
  sessions: Session[]
  /** Sätze gehören zu diesem Workout (Überschrift im Tagebuch) */
  workoutId?: string
  /** solange noch kein Satz steht: Übung heute auslassen */
  onRemove?: () => void
}) {
  const bw = !!exercise.bodyweight
  const settings = useSettings()
  const current = useMemo(() => sessions.find((s) => s.date === day)?.sets ?? [], [sessions, day])
  const prev = useMemo(() => previousSession(sessions, day), [sessions, day])
  const suggestion = suggestSet(current, prev, bw)
  const progression = useMemo(() => progressionFor(prev, bw), [prev, bw])
  const [weight, setWeight] = useState(formatNum(suggestion.weight))
  const [reps, setReps] = useState(suggestion.reps)
  const [editing, setEditing] = useState<{ set: WorkoutSet; index: number } | null>(null)

  // Nach jedem Satz, beim Tageswechsel und wenn das letzte Training feststeht: Vorschlag neu setzen
  const key = `${day}:${current.length}:${prev?.date ?? ''}:${prev?.sets.length ?? 0}`
  useEffect(() => {
    setWeight(formatNum(suggestion.weight))
    setReps(suggestion.reps)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const w = parseWeight(weight)
  const valid = w !== null && reps >= 1 && reps <= MAX_REPS
  const cmp = current.length ? compareSessions(current, prev) : null

  async function save() {
    if (w === null || !valid) return
    tick()
    // Ton für das Pausenende jetzt freischalten – Safari erlaubt das nur direkt beim Antippen
    if (settings.restTimer && settings.restSound) primeAudio()
    const set = await addSet(exercise.id, day, w, reps, workoutId)
    const all: Session[] = sessions.some((s) => s.date === day)
      ? sessions.map((s) => (s.date === day ? { ...s, sets: [...s.sets, set] } : s))
      : [{ date: day, sets: [set] }, ...sessions].sort((a, b) => b.date.localeCompare(a.date))
    if (isRecord(set, all)) {
      celebrate()
      showToast(`Neuer Rekord: ${exercise.name} ${formatSet(set, bw)}`, '🏆', 3800)
    }
    void cheerAutoGoals(set)
    // Pause nur beim echten Training heute, nicht beim Nachtragen
    restTimer.start(exercise, settings.restTimer && day === today)
  }

  function stepWeight(d: number) {
    tick()
    setWeight(formatNum(Math.max(0, (w ?? 0) + d)))
  }

  return (
    <section className="rounded-3xl bg-surface p-4" aria-label={exercise.name} data-exercise={exercise.name}>
      <div className="-my-1 flex items-center gap-1">
        <button type="button" onClick={() => navigate(paths.uebung(exercise.id))} className="flex min-w-0 flex-1 items-center justify-between gap-2 py-1 text-left">
          <h3 className="min-w-0 truncate text-[18px] font-semibold">{exercise.name}</h3>
          <span className="flex shrink-0 items-center text-[14px] font-medium text-accent">
            Verlauf
            <IconChevronRight width={18} height={18} />
          </span>
        </button>
        {current.length === 0 && onRemove && (
          <button type="button" onClick={onRemove} aria-label="Heute auslassen" title="Heute auslassen" className="-mr-2 flex size-9 shrink-0 items-center justify-center rounded-full text-[17px] text-muted">
            ✕
          </button>
        )}
      </div>
      <p className="mt-0.5 text-[14px] text-muted" data-last-time>
        {prev ? (
          <>
            Letztes Mal ({dayLabel(prev.date, today)}):{' '}
            {/* Sätze nie mittendrin umbrechen („77,5 ×“ / „7“) */}
            {prev.sets.map((s, i) => (
              <Fragment key={s.id}>
                {i > 0 && ' · '}
                <span className="whitespace-nowrap text-ink tabular-nums">{formatSet(s, bw)}</span>
              </Fragment>
            ))}
          </>
        ) : (
          'Zum ersten Mal – leg los!'
        )}
      </p>
      {exercise.note && (
        <button type="button" onClick={() => navigate(paths.uebung(exercise.id))} className="mt-1 block w-full text-left text-[14px] leading-snug text-ink" data-note aria-label={`Notiz: ${exercise.note} (bearbeiten)`}>
          <span aria-hidden className="mr-1">
            📝
          </span>
          {exercise.note}
        </button>
      )}
      {current.length === 0 && progression && (
        <p className={`mt-2 rounded-2xl px-3 py-2 text-[14px] leading-snug ${progression.kind === 'halten' ? 'bg-surface-2' : 'bg-accent/12'}`} data-progression={progression.kind}>
          <span aria-hidden className="mr-1">
            {progression.kind === 'halten' ? '🎯' : '📈'}
          </span>
          {progression.text}
        </p>
      )}
      {current.length > 0 && (
        <ol className="mt-3 flex flex-col gap-1">
          <AnimatePresence initial={false}>
            {current.map((s, i) => (
              <SetRow key={s.id} set={s} index={i} target={compareTarget(prev, i)} record={isRecord(s, sessions)} bodyweight={bw} onEdit={() => setEditing({ set: s, index: i })} />
            ))}
          </AnimatePresence>
        </ol>
      )}
      <SheetLayer>{editing && <SetEditSheet key="set-edit" set={editing.set} index={editing.index} bodyweight={bw} exercise={exercise.name} onClose={() => setEditing(null)} />}</SheetLayer>

      {/* Nächster Satz */}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Stepper
          label={bw ? 'Zusatzgewicht' : 'Gewicht'}
          unit="kg"
          value={weight}
          onChange={setWeight}
          onMinus={() => stepWeight(-WEIGHT_STEP)}
          onPlus={() => stepWeight(WEIGHT_STEP)}
          invalid={w === null}
          inputMode="decimal"
        />
        <Stepper
          label="Wiederholungen"
          unit="Wdh"
          value={String(reps)}
          onChange={(v) => setReps(Math.min(MAX_REPS, Math.max(0, Math.round(Number(v.replace(/\D/g, '')) || 0))))}
          onMinus={() => (tick(), setReps((r) => Math.max(1, r - 1)))}
          onPlus={() => (tick(), setReps((r) => Math.min(MAX_REPS, r + 1)))}
          invalid={reps < 1}
          inputMode="numeric"
        />
      </div>
      {!bw && w !== null && w >= BAR_KG && <PlateHint exerciseId={exercise.id} weight={w} />}
      <button
        type="button"
        onClick={() => void save()}
        disabled={!valid}
        className="mt-2 h-12 w-full rounded-2xl bg-accent text-[16px] font-semibold text-accent-ink transition-opacity disabled:opacity-40"
      >
        Satz {current.length + 1} eintragen
      </button>

      {cmp && cmp.prevVolume !== null && (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2 text-center" data-compare>
            {bw && cmp.volume === 0 ? (
              <>
                <Compare label="Wdh gesamt" value={String(cmp.reps)} change={cmp.prevReps !== null ? percentChange(cmp.reps, cmp.prevReps) : null} />
                <Compare label="Bester Satz" value={`${cmp.maxReps} Wdh`} change={cmp.prevMaxReps !== null ? percentChange(cmp.maxReps, cmp.prevMaxReps) : null} />
              </>
            ) : (
              <>
                <Compare label="Volumen" value={`${formatNum(cmp.volume)} kg`} change={percentChange(cmp.volume, cmp.prevVolume)} />
                <Compare label="Kraft (1RM)" value={`${formatNum(Math.round(cmp.best * 10) / 10)} kg`} change={cmp.prevBest !== null ? percentChange(cmp.best, cmp.prevBest) : null} />
              </>
            )}
          </div>
          <p className="mt-1.5 text-center text-[12px] text-muted">
            {cmp.partial !== null
              ? `Vergleich mit ${cmp.partial === 1 ? 'dem 1. Satz' : `den ersten ${cmp.partial} Sätzen`} vom letzten Mal`
              : 'Veränderung gegenüber dem letzten Training'}
          </p>
        </>
      )}
    </section>
  )
}

function SetRow({ set, index, target, record, bodyweight, onEdit }: {
  set: WorkoutSet
  index: number
  target?: WorkoutSet
  record: boolean
  bodyweight: boolean
  onEdit: () => void
}) {
  const d = deltaTo(set, target)
  return (
    <motion.li layout="position" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="flex min-h-10 items-center gap-2" data-set={index + 1}>
      <button type="button" onClick={onEdit} aria-label={`Satz ${index + 1} bearbeiten: ${formatSet(set, bodyweight)}`} className="-ml-1 flex items-center gap-2 rounded-xl py-1 pr-2 pl-1 active:bg-surface-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[13px] font-semibold text-muted tabular-nums">{index + 1}</span>
        <span className="text-[16px] font-semibold tabular-nums">{formatSet(set, bodyweight)}</span>
      </button>
      {record && (
        <span className="text-[15px]" role="img" aria-label="Rekord">
          🏆
        </span>
      )}
      <span className="ml-auto flex flex-wrap justify-end gap-1">
        {d && (d.weight !== 0 || d.reps !== 0) ? (
          <>
            {d.weight !== 0 && <Delta v={d.weight} unit="kg" />}
            {d.reps !== 0 && <Delta v={d.reps} unit="Wdh" />}
          </>
        ) : d ? (
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[12px] font-semibold text-muted">wie letztes Mal</span>
        ) : null}
      </span>
      <button
        type="button"
        onClick={() => {
          void deleteSet(set.id)
          showToast(`Satz ${index + 1} gelöscht`, '🗑️')
        }}
        aria-label={`Satz ${index + 1} löschen`}
        className="-mr-2 flex size-9 shrink-0 items-center justify-center rounded-full text-[18px] text-muted"
      >
        ×
      </button>
    </motion.li>
  )
}

const PLATES_KEY = 'hain.scheiben'
const platesOn = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(PLATES_KEY) ?? '[]') as string[]
  } catch {
    return []
  }
}

/**
 * Scheibenrechner unter der Eingabe: welche Scheiben pro Seite auf die 20-kg-Stange.
 * Jede Übung merkt sich, ob er an ist (bei Kurzhanteln braucht man ihn nicht).
 */
function PlateHint({ exerciseId, weight }: { exerciseId: string; weight: number }) {
  const [on, setOn] = useState(() => platesOn().includes(exerciseId))
  const plates = platesFor(weight)

  function toggle() {
    const next = !on
    setOn(next)
    try {
      const list = platesOn().filter((id) => id !== exerciseId)
      localStorage.setItem(PLATES_KEY, JSON.stringify(next ? [...list, exerciseId] : list))
    } catch {
      // ohne Speicher eben nur bis zum Schließen
    }
  }

  return (
    <button type="button" onClick={toggle} aria-expanded={on} className="mt-1.5 flex min-h-9 w-full items-center gap-1.5 px-1 text-left text-[13px] text-muted" data-plates>
      <span aria-hidden>🏋️</span>
      {on && plates ? (
        <span className="tabular-nums">
          Pro Seite: <span className="font-semibold text-ink">{plates.perSide.length ? plates.perSide.map(formatNum).join(' + ') : 'nur Stange'}</span>
          {plates.rest > 0 && <span className="text-warn"> · {formatNum(plates.rest)} kg nicht ladbar</span>}
          <span> · Stange {BAR_KG} kg</span>
        </span>
      ) : (
        <span className="underline decoration-dotted underline-offset-2">Scheiben pro Seite zeigen</span>
      )}
    </button>
  )
}

/** Eingetragenen Satz korrigieren (Tippfehler beim Gewicht, eine Wiederholung vergessen) */
function SetEditSheet({ set, index, bodyweight, exercise, onClose }: { set: WorkoutSet; index: number; bodyweight: boolean; exercise: string; onClose: () => void }) {
  const [weight, setWeight] = useState(formatNum(set.weight))
  const [reps, setReps] = useState(set.reps)
  const w = parseWeight(weight)
  const valid = w !== null && reps >= 1 && reps <= MAX_REPS

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (w === null || !valid) return
    await updateSet(set.id, w, reps)
    showToast(`Satz ${index + 1} geändert`, '✏️')
    onClose()
  }

  return (
    <BottomSheet
      labelledBy="set-edit-title"
      onClose={onClose}
      onSubmit={(e) => void submit(e)}
      footer={
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              void deleteSet(set.id)
              showToast(`Satz ${index + 1} gelöscht`, '🗑️')
              onClose()
            }}
            className="h-13 rounded-2xl bg-surface-2 px-4 text-[16px] font-medium text-danger"
          >
            Löschen
          </button>
          <button type="submit" disabled={!valid} className="h-13 flex-1 rounded-2xl bg-accent text-[17px] font-semibold text-accent-ink transition-opacity disabled:opacity-40">
            Speichern
          </button>
        </div>
      }
    >
      <h2 id="set-edit-title" className="text-[22px] font-bold leading-tight">
        Satz {index + 1} bearbeiten
      </h2>
      <p className="mt-0.5 text-[15px] text-muted">
        {exercise} · bisher {formatSet(set, bodyweight)}
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Stepper
          label={bodyweight ? 'Zusatzgewicht' : 'Gewicht'}
          unit="kg"
          value={weight}
          onChange={setWeight}
          onMinus={() => setWeight(formatNum(Math.max(0, (w ?? 0) - WEIGHT_STEP)))}
          onPlus={() => setWeight(formatNum((w ?? 0) + WEIGHT_STEP))}
          invalid={w === null}
          inputMode="decimal"
        />
        <Stepper
          label="Wiederholungen"
          unit="Wdh"
          value={String(reps)}
          onChange={(v) => setReps(Math.min(MAX_REPS, Math.max(0, Math.round(Number(v.replace(/\D/g, '')) || 0))))}
          onMinus={() => setReps((r) => Math.max(1, r - 1))}
          onPlus={() => setReps((r) => Math.min(MAX_REPS, r + 1))}
          invalid={reps < 1}
          inputMode="numeric"
        />
      </div>
    </BottomSheet>
  )
}

function Delta({ v, unit }: { v: number; unit: string }) {
  const up = v > 0
  return (
    <span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold tabular-nums ${up ? 'bg-accent/15 text-accent' : 'bg-danger/12 text-danger'}`}>
      {up ? '▲' : '▼'} {signed(v, unit)}
    </span>
  )
}

function Compare({ label, value, change }: { label: string; value: string; change: number | null }) {
  return (
    <div className="rounded-2xl bg-surface-2 px-2 py-2">
      <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">{label}</p>
      <p className="text-[16px] font-semibold tabular-nums">{value}</p>
      {change !== null && (
        <p className={`text-[13px] font-semibold tabular-nums ${change > 0 ? 'text-accent' : change < 0 ? 'text-danger' : 'text-muted'}`}>
          {change > 0 ? '▲ +' : change < 0 ? '▼ −' : '± '}
          {Math.abs(change)} %
        </p>
      )}
    </div>
  )
}

function Stepper({ label, unit, value, onChange, onMinus, onPlus, invalid, inputMode }: {
  label: string
  unit: string
  value: string
  onChange: (v: string) => void
  onMinus: () => void
  onPlus: () => void
  invalid: boolean
  inputMode: 'decimal' | 'numeric'
}) {
  return (
    <div className="rounded-2xl bg-surface-2 p-1.5 max-[340px]:p-1">
      <p className="truncate px-1 text-[11px] font-semibold tracking-wide text-muted uppercase">
        {/* schmale Handys: „Wdh“ statt „Wiederholungen“, die Einheit wandert in die Überschrift */}
        <span className={unit === 'Wdh' ? 'max-[400px]:hidden' : ''}>{label}</span>
        <span className="hidden max-[400px]:inline">{unit === 'Wdh' ? 'Wdh' : ` · ${unit}`}</span>
      </p>
      <div className="mt-0.5 flex items-center">
        <button type="button" onClick={onMinus} aria-label={`${label} weniger`} className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface text-[22px] font-medium max-[400px]:size-9 max-[340px]:size-8">
          −
        </button>
        <label className="flex min-w-0 flex-1 items-baseline justify-center gap-1">
          <input
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onFocus={(e) => e.target.select()}
            inputMode={inputMode}
            aria-label={label}
            aria-invalid={invalid}
            className={`w-full min-w-0 bg-transparent text-center text-[20px] font-bold tabular-nums outline-none max-[340px]:text-[17px] ${invalid ? 'text-danger' : ''}`}
          />
          {/* auf schmalen Handys weglassen – die Einheit steht schon in der Überschrift */}
          <span className="shrink-0 text-[12px] text-muted max-[400px]:hidden">{unit}</span>
        </label>
        <button type="button" onClick={onPlus} aria-label={`${label} mehr`} className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface text-[22px] font-medium max-[400px]:size-9 max-[340px]:size-8">
          +
        </button>
      </div>
    </div>
  )
}

