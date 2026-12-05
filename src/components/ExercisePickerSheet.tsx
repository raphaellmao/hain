import { useMemo, useState } from 'react'
import { BottomSheet } from './BottomSheet'
import { createExercise } from '../db/gymRepo'
import { EXERCISE_NAME_MAX, EXERCISE_PRESETS, type Session } from '../domain/gym'
import { formatDayMonth } from '../domain/dates'
import type { Exercise } from '../domain/types'

const norm = (s: string) => s.toLocaleLowerCase('de').trim()

/** Übung fürs Training wählen – zuletzt trainierte oben, neue per Name oder Vorschlag */
export function ExercisePickerSheet({ exercises, sessions, exclude, onPick, onClose }: {
  exercises: Exercise[]
  sessions: Map<string, Session[]>
  exclude: string[]
  onPick: (id: string) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const q = norm(query)
  const last = (id: string) => sessions.get(id)?.[0]?.date ?? ''

  const list = useMemo(
    () =>
      exercises
        .filter((e) => !exclude.includes(e.id) && (!q || norm(e.name).includes(q)))
        .sort((a, b) => last(b.id).localeCompare(last(a.id)) || a.order - b.order),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [exercises, exclude, q, sessions],
  )
  const known = new Set(exercises.map((e) => norm(e.name)))
  const presets = EXERCISE_PRESETS.filter((p) => !known.has(norm(p.name)) && (!q || norm(p.name).includes(q)))
  const exact = exercises.some((e) => norm(e.name) === q) || EXERCISE_PRESETS.some((p) => norm(p.name) === q)

  async function create(name: string, bodyweight = false) {
    onPick(await createExercise(name, bodyweight))
  }

  return (
    <BottomSheet labelledBy="pick-title" onClose={onClose}>
      <h2 id="pick-title" className="text-[22px] font-bold leading-tight">
        Übung hinzufügen
      </h2>
      <input
        value={query}
        maxLength={EXERCISE_NAME_MAX}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Suchen oder neue Übung"
        aria-label="Übung suchen"
        className="mt-3 h-12 w-full rounded-2xl bg-surface-2 px-4 text-[16px] outline-none placeholder:text-muted focus:ring-2 focus:ring-accent"
      />
      {q && !exact && (
        <button type="button" onClick={() => void create(query)} className="mt-2 flex h-12 w-full items-center gap-2 rounded-2xl bg-accent px-4 text-left text-[16px] font-semibold text-accent-ink">
          + „{query.trim()}“ neu anlegen
        </button>
      )}

      {list.length > 0 && (
        <ul className="mt-3 flex flex-col overflow-hidden rounded-2xl bg-surface-2">
          {list.map((e) => (
            <li key={e.id} className="border-b border-line last:border-0">
              <button type="button" onClick={() => onPick(e.id)} className="flex min-h-12 w-full items-center justify-between gap-2 px-4 text-left">
                <span className="truncate text-[16px]">{e.name}</span>
                <span className="shrink-0 text-[13px] text-muted">{last(e.id) ? `zuletzt ${formatDayMonth(last(e.id))}` : 'neu'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {presets.length > 0 && (
        <>
          <p className="mt-4 mb-1.5 px-1 text-[13px] font-semibold tracking-wide text-muted uppercase">Vorschläge</p>
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <button key={p.name} type="button" onClick={() => void create(p.name, p.bodyweight)} className="h-10 rounded-full bg-surface-2 px-3.5 text-[15px]">
                {p.name}
              </button>
            ))}
          </div>
        </>
      )}
    </BottomSheet>
  )
}
