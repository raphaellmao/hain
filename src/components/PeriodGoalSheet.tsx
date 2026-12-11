import { useState, type FormEvent } from 'react'
import { BottomSheet } from './BottomSheet'
import { deletePeriodGoal, savePeriodGoal } from '../db/goalsRepo'
import { useHabits } from '../db/hooks'
import { looksLikeTraining, PERIOD_SCOPES, PERIOD_TITLE_MAX, PERIOD_UNIT_SUGGESTIONS, periodName, periodOf, SCOPE_TEXT } from '../domain/periodGoals'
import type { DateStr } from '../domain/dates'
import type { PeriodGoal, PeriodScope } from '../domain/types'
import { confirmDialog } from '../lib/confirm'

export interface PeriodSheetState {
  scope: PeriodScope
  goal?: PeriodGoal
  /** im Voraus planen: Ziel für diesen (künftigen) Zeitraum */
  period?: DateStr
}

const EXAMPLES: Record<PeriodScope, string[]> = {
  woche: ['3 × Gym', 'Steuererklärung abschicken', '2 × laufen', 'Ein Kapitel lesen'],
  monat: ['12 × Training', '100 km laufen', 'Ein Buch lesen', '200 € sparen'],
  jahr: ['150 × Training', '1000 km laufen', '12 Bücher lesen', '3000 € sparen', 'Halbmarathon laufen'],
}

/** „3 × Gym“ → Zahl 3, Titel „Gym“ (nur als Vorschlag beim Antippen eines Beispiels) */
function splitExample(text: string): { title: string; target?: number; unit?: string } {
  const times = /^(\d+)\s*×\s*(.+)$/.exec(text)
  if (times) return { title: times[2], target: Number(times[1]), unit: 'Mal' }
  const amount = /^(\d+)\s*(km|€|Bücher)\s+(.+)$/.exec(text)
  if (amount) return { title: text, target: Number(amount[1]), unit: amount[2] }
  return { title: text }
}

/** Wochen- oder Monatsziel anlegen bzw. bearbeiten */
export function PeriodGoalSheet({ state, today, onClose }: { state: PeriodSheetState; today: DateStr; onClose: () => void }) {
  const editing = state.goal
  const [scope, setScope] = useState<PeriodScope>(editing?.scope ?? state.scope)
  const [title, setTitle] = useState(editing?.title ?? '')
  const [counted, setCounted] = useState(editing?.target !== undefined)
  const [target, setTarget] = useState(String(editing?.target ?? 3))
  const [unit, setUnit] = useState(editing?.unit ?? 'Mal')
  // Automatisch zählen: bis zur eigenen Wahl vorgeschlagen, wenn der Titel nach Training klingt
  // Wie gezählt wird: bis zur eigenen Wahl vorgeschlagen – „Gym“ → Training, „Lesen“ → die Gewohnheit „Lesen“
  const habits = useHabits()
  const habitList = (habits ?? []).filter((h) => !h.archived)
  const matchingHabit = habitList.find((h) => title.trim().length >= 3 && title.toLocaleLowerCase('de').includes(h.name.toLocaleLowerCase('de')))
  const [sourceChoice, setSourceChoice] = useState<'hand' | 'training' | 'habit' | null>(editing ? (editing.auto ?? 'hand') : null)
  const [habitChoice, setHabitChoice] = useState<string | null>(editing?.habitId ?? null)
  const source = sourceChoice ?? (looksLikeTraining(title) ? 'training' : matchingHabit ? 'habit' : 'hand')
  const habitId = habitChoice ?? matchingHabit?.id ?? habitList[0]?.id ?? null
  const auto = source === 'training' ? { auto: 'training' as const } : source === 'habit' && habitId ? { auto: 'habit' as const, habitId } : {}

  const n = Number(target.replace(',', '.'))
  const valid = title.trim() !== '' && (!counted || (Number.isFinite(n) && n > 0 && n <= 100000))

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!valid) return
    await savePeriodGoal(
      { title, scope, period: editing?.period ?? state.period ?? periodOf(scope, today), ...(counted ? { target: n, unit, ...auto } : {}) },
      editing?.id,
    )
    onClose()
  }

  async function remove() {
    if (!editing) return
    if (await confirmDialog({ title: 'Ziel löschen?', message: `„${editing.title}“`, confirm: 'Löschen', danger: true })) {
      await deletePeriodGoal(editing.id)
      onClose()
    }
  }

  return (
    <BottomSheet
      labelledBy="period-title"
      onClose={onClose}
      onSubmit={(e) => void submit(e)}
      footer={
        <div className="flex gap-2">
          {editing && (
            <button type="button" onClick={() => void remove()} className="h-13 rounded-2xl bg-surface-2 px-4 text-[16px] font-medium text-danger">
              Löschen
            </button>
          )}
          <button type="submit" disabled={!valid} className="h-13 flex-1 rounded-2xl bg-accent text-[17px] font-semibold text-accent-ink transition-opacity disabled:opacity-40">
            {editing ? 'Speichern' : 'Ziel setzen'}
          </button>
        </div>
      }
    >
      <h2 id="period-title" className="text-[22px] font-bold leading-tight">
        {editing ? 'Ziel bearbeiten' : state.period ? `${SCOPE_TEXT[scope].goal} für ${periodName(scope, state.period)}` : SCOPE_TEXT[scope].goal}
      </h2>
      {!editing && !state.period && (
        <div className="mt-3 grid grid-cols-3 gap-1 rounded-2xl bg-surface-2 p-1" role="group" aria-label="Zeitraum">
          {PERIOD_SCOPES.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={scope === s}
              onClick={() => setScope(s)}
              className={`h-10 rounded-xl text-[15px] font-medium ${scope === s ? 'bg-surface shadow-sm' : 'text-muted'}`}
            >
              {SCOPE_TEXT[s].title}
            </button>
          ))}
        </div>
      )}
      <input
        autoFocus={!editing}
        value={title}
        maxLength={PERIOD_TITLE_MAX}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={SCOPE_TEXT[scope].question}
        aria-label="Ziel"
        className="mt-3 h-12 w-full rounded-2xl bg-surface-2 px-4 text-[16px] outline-none placeholder:text-muted focus:ring-2 focus:ring-accent"
      />
      {!editing && title === '' && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {EXAMPLES[scope].map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => {
                const s = splitExample(ex)
                setTitle(s.title)
                setCounted(s.target !== undefined)
                if (s.target) setTarget(String(s.target))
                if (s.unit) setUnit(s.unit)
              }}
              className="h-9 rounded-full bg-surface-2 px-3 text-[14px]"
            >
              {ex}
            </button>
          ))}
        </div>
      )}

      <label className="mt-4 flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4">
        <span className="text-[16px]">Mit Zahl (z. B. 3 Mal, 100 km)</span>
        <input type="checkbox" checked={counted} onChange={(e) => setCounted(e.target.checked)} className="size-5 accent-[var(--accent)]" />
      </label>
      {counted && (
        <div className="mt-2">
          <div className="flex items-center gap-2">
            <input
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              inputMode="decimal"
              aria-label="Zielzahl"
              className="h-12 w-24 rounded-2xl bg-surface-2 px-4 text-center text-[17px] font-semibold tabular-nums outline-none focus:ring-2 focus:ring-accent"
            />
            <input
              value={unit}
              maxLength={20}
              onChange={(e) => setUnit(e.target.value)}
              aria-label="Einheit"
              placeholder="Einheit"
              className="h-12 min-w-0 flex-1 rounded-2xl bg-surface-2 px-4 text-[16px] outline-none focus:ring-2 focus:ring-accent"
            />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {PERIOD_UNIT_SUGGESTIONS.map((u) => (
              <button
                key={u}
                type="button"
                aria-pressed={unit === u}
                onClick={() => setUnit(u)}
                className={`h-9 rounded-full px-3 text-[14px] ${unit === u ? 'bg-ink text-bg' : 'bg-surface-2'}`}
              >
                {u}
              </button>
            ))}
          </div>
          <p className="mt-4 mb-1.5 px-1 text-[13px] font-semibold tracking-wide text-muted uppercase">Zählt</p>
          <div className="grid grid-cols-3 gap-1 rounded-2xl bg-surface-2 p-1" role="radiogroup" aria-label="Wie gezählt wird">
            {(
              [
                ['hand', 'Von Hand'],
                ['training', '🏋️ Training'],
                ['habit', '🌱 Gewohnheit'],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={source === v}
                disabled={v === 'habit' && habitList.length === 0}
                onClick={() => setSourceChoice(v)}
                className={`h-10 rounded-xl text-[14px] font-medium disabled:opacity-30 ${source === v ? 'bg-surface shadow-sm' : 'text-muted'}`}
              >
                {label}
              </button>
            ))}
          </div>
          {source === 'training' && <p className="mt-1.5 px-1 text-[13px] text-muted">Jeder Tag mit mindestens einem Satz im Training zählt mit.</p>}
          {source === 'habit' && (
            <>
              <p className="mt-1.5 px-1 text-[13px] text-muted">Jeder Tag, an dem du die Gewohnheit abhakst, zählt mit.</p>
              <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Welche Gewohnheit">
                {habitList.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    role="radio"
                    aria-checked={habitId === h.id}
                    onClick={() => setHabitChoice(h.id)}
                    className={`h-9 rounded-full px-3 text-[14px] ${habitId === h.id ? 'bg-ink text-bg' : 'bg-surface-2'}`}
                  >
                    {h.emoji} {h.name}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </BottomSheet>
  )
}
