import { useState } from 'react'
import { motion } from 'motion/react'
import { goBack, navigate, paths } from '../app/router'
import { useBigGoal, useToday } from '../db/hooks'
import { saveBigGoal } from '../db/goalsRepo'
import { GOAL_EMOJIS, GOAL_TEXT_MAX, GOAL_TITLE_MAX } from '../domain/bigGoals'
import { addDays, shiftMonth, type DateStr } from '../domain/dates'
import type { BigGoal } from '../domain/types'
import { setPlanIntent } from '../lib/planIntent'

const TIME_SUGGESTIONS = ['1 Stunde', '3 Stunden', '5 Stunden', '10 Stunden']

/** Großes Ziel anlegen oder bearbeiten */
export function BigGoalFormScreen({ id }: { id?: string }) {
  const goal = useBigGoal(id ?? '')
  if (id && goal === undefined) return null
  return <Form goal={id ? (goal ?? undefined) : undefined} />
}

function Form({ goal }: { goal?: BigGoal }) {
  const today = useToday()
  const [title, setTitle] = useState(goal?.title ?? '')
  const [emoji, setEmoji] = useState(goal?.emoji ?? '🎯')
  const [why, setWhy] = useState(goal?.why ?? '')
  const [deadline, setDeadline] = useState<DateStr>(goal?.deadline ?? '')
  const [context, setContext] = useState(goal?.context ?? '')
  const [time, setTime] = useState(goal?.timePerWeek ?? '')
  const [saving, setSaving] = useState(false)
  const valid = title.trim() !== ''

  const inMonths = (n: number) => addDays(`${shiftMonth(today.slice(0, 7), n)}-01`, Number(today.slice(8, 10)) - 1)
  const QUICK = [
    { label: '3 Monate', date: inMonths(3) },
    { label: '6 Monate', date: inMonths(6) },
    { label: '1 Jahr', date: inMonths(12) },
  ]

  async function save() {
    if (!valid || saving) return
    setSaving(true)
    const saved = await saveBigGoal({ title, emoji, why, deadline: deadline || undefined, context, timePerWeek: time }, goal?.id)
    if (goal) goBack(paths.ziel(saved))
    else {
      setPlanIntent(saved)
      navigate(paths.ziel(saved), { replace: true })
    }
  }

  const input = 'w-full rounded-2xl bg-surface px-4 text-[16px] outline-none placeholder:text-muted focus:ring-2 focus:ring-accent'

  return (
    <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 34 }} className="min-h-dvh">
      <div className="px-safe pt-safe pb-32">
        <div className="flex h-12 items-center justify-between">
          <button type="button" onClick={() => goBack(goal ? paths.ziel(goal.id) : paths.ziele)} className="-ml-1 h-11 pr-3 text-[17px] text-accent">
            Abbrechen
          </button>
          <h1 className="text-[17px] font-semibold">{goal ? 'Bearbeiten' : 'Großes Ziel'}</h1>
          <span className="w-20" />
        </div>

        <Field label="Was willst du erreichen?">
          <input autoFocus={!goal} value={title} maxLength={GOAL_TITLE_MAX} onChange={(e) => setTitle(e.target.value)} aria-label="Ziel" placeholder="z. B. Halbmarathon unter 2 Stunden" className={`${input} h-13`} />
          <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="Symbol">
            {GOAL_EMOJIS.map((e) => (
              <button
                key={e}
                type="button"
                aria-pressed={emoji === e}
                aria-label={`Symbol ${e}`}
                onClick={() => setEmoji(e)}
                className={`flex size-11 items-center justify-center rounded-xl text-[22px] ${emoji === e ? 'bg-surface ring-2 ring-accent' : ''}`}
              >
                {e}
              </button>
            ))}
          </div>
        </Field>

        <Field label="Warum ist es dir wichtig?" hint="Hilft an zähen Tagen – und Claude beim Planen.">
          <textarea value={why} maxLength={GOAL_TEXT_MAX} rows={2} onChange={(e) => setWhy(e.target.value)} aria-label="Warum" placeholder="z. B. Ich will mir beweisen, dass ich dranbleiben kann." className={`${input} py-3`} />
        </Field>

        <Field label="Bis wann?">
          <div className="flex gap-2">
            <input type="date" value={deadline} min={today} onChange={(e) => setDeadline(e.target.value)} aria-label="Frist" className={`${input} h-12 min-w-0 flex-1`} />
            {deadline && (
              <button type="button" onClick={() => setDeadline('')} className="h-12 rounded-2xl bg-surface px-4 text-[15px] text-muted">
                Offen
              </button>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {QUICK.map((q) => (
              <button key={q.label} type="button" aria-pressed={deadline === q.date} onClick={() => setDeadline(q.date)} className={`h-9 rounded-full px-3 text-[14px] ${deadline === q.date ? 'bg-ink text-bg' : 'bg-surface'}`}>
                in {q.label}
              </button>
            ))}
          </div>
        </Field>

        <Field label="Wo stehst du gerade?" hint="Je ehrlicher, desto besser passt der Plan.">
          <textarea value={context} maxLength={GOAL_TEXT_MAX} rows={3} onChange={(e) => setContext(e.target.value)} aria-label="Ausgangslage" placeholder="z. B. Ich laufe 2× pro Woche 5 km, Bestzeit 10 km: 58 min." className={`${input} py-3`} />
        </Field>

        <Field label="Wie viel Zeit pro Woche?">
          <input value={time} maxLength={60} onChange={(e) => setTime(e.target.value)} aria-label="Zeit pro Woche" placeholder="z. B. 3 Stunden" className={`${input} h-12`} />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {TIME_SUGGESTIONS.map((t) => (
              <button key={t} type="button" aria-pressed={time === t} onClick={() => setTime(t)} className={`h-9 rounded-full px-3 text-[14px] ${time === t ? 'bg-ink text-bg' : 'bg-surface'}`}>
                {t}
              </button>
            ))}
          </div>
        </Field>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/90 px-safe pt-3 pb-safe backdrop-blur-md">
        <button
          type="button"
          onClick={() => void save()}
          disabled={!valid || saving}
          className="mx-auto mb-3 block h-13 w-full max-w-md rounded-2xl bg-accent text-[17px] font-semibold text-accent-ink transition-opacity disabled:opacity-40"
        >
          {goal ? 'Speichern' : 'Weiter: Plan erarbeiten'}
        </button>
      </div>
    </motion.div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="mt-5" role="group" aria-label={label}>
      <span className="mb-1.5 block px-1 text-[13px] font-semibold tracking-wide text-muted uppercase" aria-hidden>
        {label}
      </span>
      {children}
      {hint && <span className="mt-1.5 block px-1 text-[13px] text-muted">{hint}</span>}
    </div>
  )
}
