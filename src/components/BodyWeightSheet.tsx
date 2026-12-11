import { useState, type FormEvent } from 'react'
import { BottomSheet } from './BottomSheet'
import { setBodyWeight } from '../db/gymRepo'
import { BODY_STEP, cleanKg, formatKg } from '../domain/bodyWeight'
import { formatLong, type DateStr } from '../domain/dates'
import { tick } from '../lib/haptics'
import { showToast } from '../lib/toast'

const fmt = (kg: number) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(kg)

/** Körpergewicht für einen Tag eintragen – vorbelegt mit dem letzten Wert */
export function BodyWeightSheet({ date, today, initial, onClose }: { date: DateStr; today: DateStr; initial: number; onClose: () => void }) {
  const [text, setText] = useState(fmt(initial))
  const kg = cleanKg(Number(text.replace(',', '.')))

  function step(d: number) {
    tick()
    setText(fmt(Math.round(((kg ?? initial) + d) * 10) / 10))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (kg === null) return
    await setBodyWeight(date, kg)
    showToast(`${formatKg(kg)} eingetragen`, '⚖️')
    onClose()
  }

  const btn = 'flex h-12 min-w-12 items-center justify-center rounded-2xl bg-surface-2 px-2 text-[16px] font-semibold tabular-nums'
  return (
    <BottomSheet
      labelledBy="bw-title"
      onClose={onClose}
      onSubmit={(e) => void submit(e)}
      footer={
        <button type="submit" disabled={kg === null} className="h-13 w-full rounded-2xl bg-accent text-[17px] font-semibold text-accent-ink transition-opacity disabled:opacity-40">
          Speichern
        </button>
      }
    >
      <h2 id="bw-title" className="text-[22px] font-bold leading-tight">
        Körpergewicht
      </h2>
      <p className="mt-0.5 text-[15px] text-muted">{date === today ? 'Heute' : formatLong(date)} · am besten morgens, vor dem Frühstück</p>
      <div className="mt-4 flex items-center gap-2">
        <button type="button" onClick={() => step(-1)} aria-label="1 kg weniger" className={btn}>
          −1
        </button>
        <button type="button" onClick={() => step(-BODY_STEP)} aria-label="0,1 kg weniger" className={btn}>
          −,1
        </button>
        <label className="flex min-w-0 flex-1 items-baseline justify-center gap-1">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onFocus={(e) => e.target.select()}
            inputMode="decimal"
            aria-label="Gewicht in kg"
            aria-invalid={kg === null}
            className={`w-full min-w-0 bg-transparent text-center text-[34px] font-bold tabular-nums outline-none ${kg === null ? 'text-danger' : ''}`}
          />
          <span className="shrink-0 text-[15px] text-muted">kg</span>
        </label>
        <button type="button" onClick={() => step(BODY_STEP)} aria-label="0,1 kg mehr" className={btn}>
          +,1
        </button>
        <button type="button" onClick={() => step(1)} aria-label="1 kg mehr" className={btn}>
          +1
        </button>
      </div>
    </BottomSheet>
  )
}
