import { useState, type FormEvent } from 'react'
import { BottomSheet } from './BottomSheet'
import { deleteWorkout, saveWorkout, type WorkoutItem } from '../db/gymRepo'
import { EXERCISE_NAME_MAX, EXERCISE_PRESETS } from '../domain/gym'
import { MAX_WORKOUT_EXERCISES, WORKOUT_EMOJIS, WORKOUT_NAME_MAX, WORKOUT_PRESETS } from '../domain/workouts'
import type { Exercise, Workout } from '../domain/types'
import { confirmDialog } from '../lib/confirm'

const norm = (s: string) => s.toLocaleLowerCase('de').trim()

/** Eintrag mit Anzeigename – vorhandene Übung (id) oder neue (nur Name) */
type Item = WorkoutItem & { label: string }

/** Workout anlegen oder bearbeiten: Name, Symbol, Übungen in Reihenfolge */
export function WorkoutSheet({ workout, exercises, onClose, onSaved }: {
  workout?: Workout
  exercises: Exercise[]
  onClose: () => void
  onSaved?: (id: string) => void
}) {
  const byName = (name: string): Item => {
    const ex = exercises.find((e) => norm(e.name) === norm(name))
    if (ex) return { id: ex.id, label: ex.name }
    const preset = EXERCISE_PRESETS.find((p) => norm(p.name) === norm(name))
    return { name: preset?.name ?? name.trim(), bodyweight: preset?.bodyweight, label: preset?.name ?? name.trim() }
  }
  const [name, setName] = useState(workout?.name ?? '')
  const [emoji, setEmoji] = useState(workout?.emoji ?? '💪')
  const [days, setDays] = useState<number[]>(workout?.days ?? [])
  const [items, setItems] = useState<Item[]>(
    () =>
      workout?.exerciseIds
        .map((id) => exercises.find((e) => e.id === id))
        .filter((e): e is Exercise => !!e)
        .map((e) => ({ id: e.id, label: e.name })) ?? [],
  )
  const [query, setQuery] = useState('')
  const q = norm(query)
  const chosen = new Set(items.map((i) => norm(i.label)))
  const full = items.length >= MAX_WORKOUT_EXERCISES

  const existing = exercises.filter((e) => !chosen.has(norm(e.name)) && (!q || norm(e.name).includes(q)))
  const known = new Set(exercises.map((e) => norm(e.name)))
  const presets = EXERCISE_PRESETS.filter((p) => !known.has(norm(p.name)) && !chosen.has(norm(p.name)) && (!q || norm(p.name).includes(q)))
  const exact = q !== '' && (chosen.has(q) || exercises.some((e) => norm(e.name) === q) || EXERCISE_PRESETS.some((p) => norm(p.name) === q))

  const valid = name.trim() !== '' && items.length > 0

  function add(item: Item) {
    if (full || chosen.has(norm(item.label))) return
    setItems((l) => [...l, item])
    setQuery('')
  }

  function move(i: number, d: -1 | 1) {
    setItems((l) => {
      const j = i + d
      if (j < 0 || j >= l.length) return l
      const n = [...l]
      ;[n[i], n[j]] = [n[j], n[i]]
      return n
    })
  }

  function applyPreset(p: (typeof WORKOUT_PRESETS)[number]) {
    setName(p.name)
    setEmoji(p.emoji)
    setItems(p.exercises.map(byName))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!valid) return
    const id = await saveWorkout({ name, emoji, days, items: items.map(({ label: _label, ...it }) => it as WorkoutItem) }, workout?.id)
    onSaved?.(id)
    onClose()
  }

  async function remove() {
    if (!workout) return
    if (await confirmDialog({ title: `„${workout.name}“ löschen?`, message: 'Die Übungen und alle eingetragenen Sätze bleiben erhalten.', confirm: 'Löschen', danger: true })) {
      await deleteWorkout(workout.id)
      onClose()
    }
  }

  return (
    <BottomSheet
      labelledBy="workout-title"
      onClose={onClose}
      onSubmit={(e) => void submit(e)}
      footer={
        <div className="flex gap-2">
          {workout && (
            <button type="button" onClick={() => void remove()} className="h-13 rounded-2xl bg-surface-2 px-4 text-[16px] font-medium text-danger">
              Löschen
            </button>
          )}
          <button type="submit" disabled={!valid} className="h-13 flex-1 rounded-2xl bg-accent text-[17px] font-semibold text-accent-ink transition-opacity disabled:opacity-40">
            {workout ? 'Speichern' : 'Workout anlegen'}
          </button>
        </div>
      }
    >
      <h2 id="workout-title" className="text-[22px] font-bold leading-tight">
        {workout ? 'Workout bearbeiten' : 'Neues Workout'}
      </h2>

      {!workout && name === '' && items.length === 0 && (
        <>
          <p className="mt-3 mb-1.5 px-1 text-[13px] font-semibold tracking-wide text-muted uppercase">Vorlagen</p>
          <div className="flex flex-wrap gap-1.5">
            {WORKOUT_PRESETS.map((p) => (
              <button key={p.name} type="button" onClick={() => applyPreset(p)} className="h-10 rounded-full bg-surface-2 px-3.5 text-[15px]">
                {p.emoji} {p.name}
              </button>
            ))}
          </div>
        </>
      )}

      <div className="mt-3 flex gap-2">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-surface-2 text-[24px]" aria-hidden>
          {emoji}
        </span>
        <input
          value={name}
          maxLength={WORKOUT_NAME_MAX}
          onChange={(e) => setName(e.target.value)}
          placeholder="z. B. Arme, Brust, Push"
          aria-label="Name des Workouts"
          className="h-12 min-w-0 flex-1 rounded-2xl bg-surface-2 px-4 text-[17px] font-semibold outline-none placeholder:font-normal placeholder:text-muted focus:ring-2 focus:ring-accent"
        />
      </div>
      <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="Symbol">
        {WORKOUT_EMOJIS.map((e) => (
          <button
            key={e}
            type="button"
            aria-pressed={emoji === e}
            aria-label={`Symbol ${e}`}
            onClick={() => setEmoji(e)}
            className={`size-10 rounded-xl text-[20px] ${emoji === e ? 'bg-accent/25 ring-2 ring-accent' : 'bg-surface-2'}`}
          >
            {e}
          </button>
        ))}
      </div>

      <p className="mt-4 mb-1.5 px-1 text-[13px] font-semibold tracking-wide text-muted uppercase">An welchen Tagen?</p>
      <div className="grid grid-cols-7 gap-1" role="group" aria-label="Wochenplan">
        {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d, i) => (
          <button
            key={d}
            type="button"
            aria-pressed={days.includes(i)}
            onClick={() => setDays((l) => (l.includes(i) ? l.filter((x) => x !== i) : [...l, i]))}
            className={`h-10 rounded-xl text-[14px] font-semibold ${days.includes(i) ? 'bg-accent text-accent-ink' : 'bg-surface-2 text-muted'}`}
          >
            {d}
          </button>
        ))}
      </div>
      <p className="mt-1 px-1 text-[13px] text-muted">
        {days.length ? 'An diesen Tagen zeigt „Heute“ das Workout als dran.' : 'Ohne Tage: Hain schlägt vor, was am längsten her ist.'}
      </p>

      <p className="mt-4 mb-1.5 px-1 text-[13px] font-semibold tracking-wide text-muted uppercase">
        Übungen{items.length > 0 && ` (${items.length})`}
      </p>
      {items.length > 0 ? (
        <ol className="flex flex-col overflow-hidden rounded-2xl bg-surface-2" aria-label="Übungen im Workout">
          {items.map((it, i) => (
            <li key={it.label} className="flex min-h-12 items-center gap-1 border-b border-line pl-4 last:border-0" data-workout-item={it.label}>
              <span className="w-5 shrink-0 text-[14px] text-muted tabular-nums">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-[16px]">
                {it.label}
                {!('id' in it) && <span className="ml-1.5 text-[12px] text-muted">neu</span>}
              </span>
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`${it.label} nach oben`} className="size-10 text-[18px] text-muted disabled:opacity-25">
                ↑
              </button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label={`${it.label} nach unten`} className="size-10 text-[18px] text-muted disabled:opacity-25">
                ↓
              </button>
              <button type="button" onClick={() => setItems((l) => l.filter((_, k) => k !== i))} aria-label={`${it.label} entfernen`} className="size-10 text-[18px] text-muted">
                ✕
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="px-1 text-[14px] text-muted">Noch keine Übung – wähl unten aus oder tipp einen Namen ein.</p>
      )}

      {!full && (
        <>
          <input
            value={query}
            maxLength={EXERCISE_NAME_MAX}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (q && !exact) add(byName(query))
              }
            }}
            placeholder="Übung suchen oder neu eintippen"
            aria-label="Übung für das Workout"
            className="mt-3 h-12 w-full rounded-2xl bg-surface-2 px-4 text-[16px] outline-none placeholder:text-muted focus:ring-2 focus:ring-accent"
          />
          {q && !exact && (
            <button type="button" onClick={() => add(byName(query))} className="mt-2 flex h-11 w-full items-center rounded-2xl bg-accent px-4 text-left text-[15px] font-semibold text-accent-ink">
              + „{query.trim()}“ dazunehmen
            </button>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {existing.map((e) => (
              <button key={e.id} type="button" onClick={() => add({ id: e.id, label: e.name })} className="h-10 rounded-full border border-line bg-surface-2 px-3.5 text-[15px]">
                + {e.name}
              </button>
            ))}
            {presets.map((p) => (
              <button key={p.name} type="button" onClick={() => add({ name: p.name, bodyweight: p.bodyweight, label: p.name })} className="h-10 rounded-full bg-surface-2 px-3.5 text-[15px] text-muted">
                + {p.name}
              </button>
            ))}
          </div>
        </>
      )}
    </BottomSheet>
  )
}
