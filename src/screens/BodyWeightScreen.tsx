import { useMemo, useState } from 'react'
import { goBack, paths } from '../app/router'
import { useBodyWeights, useSettings, useToday } from '../db/hooks'
import { deleteBodyWeight } from '../db/gymRepo'
import { saveSettings } from '../db/repo'
import { averageAt, cleanKg, formatKg, signedKg, targetProgress, weightTrend } from '../domain/bodyWeight'
import { addDays, diffDays, formatDayMonth, formatWeekdayShort, type DateStr } from '../domain/dates'
import type { BodyWeight } from '../domain/types'
import { BodyWeightSheet } from '../components/BodyWeightSheet'
import { SheetLayer } from '../components/SheetLayer'
import { IconChevronLeft } from '../components/icons'
import { confirmDialog } from '../lib/confirm'
import { showToast } from '../lib/toast'

/** Körpergewicht: Stand, Trend (7-Tage-Durchschnitt), Zielgewicht, Verlauf, alle Einträge */
export function BodyWeightScreen() {
  const weights = useBodyWeights()
  const today = useToday()
  const settings = useSettings()
  const [sheet, setSheet] = useState<DateStr | null>(null)
  const [targetText, setTargetText] = useState<string | null>(null)
  const trend = useMemo(() => (weights ? weightTrend(weights, today) : null), [weights, today])

  if (!weights) return null
  const target = settings.bodyTarget
  const progress = target !== undefined ? targetProgress(weights, target) : null
  const todayEntry = weights.find((w) => w.date === today)
  const initial = todayEntry?.kg ?? weights.at(-1)?.kg ?? 75

  async function saveTarget() {
    const v = targetText ? cleanKg(Number(targetText.replace(',', '.'))) : null
    await saveSettings({ bodyTarget: v ?? undefined })
    setTargetText(null)
  }

  async function remove(w: BodyWeight) {
    if (await confirmDialog({ title: 'Eintrag löschen?', message: `${formatKg(w.kg)} am ${formatDayMonth(w.date)}`, confirm: 'Löschen', danger: true })) {
      await deleteBodyWeight(w.date)
      showToast('Eintrag gelöscht', '🗑️')
    }
  }

  return (
    <div className="pb-nav">
      <header className="px-safe pt-safe">
        <button type="button" onClick={() => goBack(paths.training)} className="-ml-2 flex h-11 items-center gap-0.5 pr-3 text-[17px] font-medium text-accent">
          <IconChevronLeft width={22} height={22} />
          Training
        </button>
        <h1 className="text-[32px] font-bold leading-tight">Körpergewicht</h1>
      </header>

      <main className="px-safe mt-4 flex flex-col gap-4">
        <section className="rounded-3xl bg-surface p-4" data-weight-now>
          {trend ? (
            <>
              <p className="text-[44px] leading-none font-bold tabular-nums">{formatKg(trend.last.kg)}</p>
              <p className="mt-1.5 text-[14px] text-muted tabular-nums">
                {trend.last.date === today ? 'heute' : `${formatWeekdayShort(trend.last.date)}, ${formatDayMonth(trend.last.date)}`} · Ø 7 Tage {formatKg(trend.avg)}
              </p>
              {trend.change !== null && (
                <p className="mt-0.5 text-[15px] font-semibold tabular-nums" data-weight-change>
                  {signedKg(trend.change)} <span className="font-normal text-muted">in {trend.days} Tagen (Durchschnitt)</span>
                </p>
              )}
            </>
          ) : (
            <p className="text-[15px] leading-snug text-muted">
              Noch kein Eintrag. Am aussagekräftigsten: morgens nach dem Aufstehen wiegen. Einzelne Tage schwanken – Hain zeigt dir deshalb den 7-Tage-Durchschnitt.
            </p>
          )}
          <button type="button" onClick={() => setSheet(today)} className="mt-3 h-12 w-full rounded-2xl bg-accent text-[16px] font-semibold text-accent-ink">
            {todayEntry ? `Heute ändern (${formatKg(todayEntry.kg)})` : 'Heute eintragen'}
          </button>
        </section>

        <section className="rounded-3xl bg-surface p-4" data-weight-target>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold">Zielgewicht</h2>
            {targetText === null && (
              <button type="button" onClick={() => setTargetText(target !== undefined ? String(target).replace('.', ',') : '')} className="h-9 text-[15px] font-medium text-accent">
                {target !== undefined ? 'Ändern' : 'Festlegen'}
              </button>
            )}
          </div>
          {targetText !== null ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void saveTarget()
              }}
              className="mt-2 flex gap-2"
            >
              <input
                autoFocus
                value={targetText}
                onChange={(e) => setTargetText(e.target.value)}
                inputMode="decimal"
                placeholder="z. B. 78"
                aria-label="Zielgewicht in kg"
                className="h-12 min-w-0 flex-1 rounded-2xl bg-surface-2 px-4 text-[17px] font-semibold tabular-nums outline-none focus:ring-2 focus:ring-accent"
              />
              <button type="submit" className="h-12 rounded-2xl bg-accent px-4 text-[16px] font-semibold text-accent-ink">
                OK
              </button>
            </form>
          ) : target !== undefined ? (
            <>
              <p className="mt-1 text-[15px] tabular-nums">
                {formatKg(target)}
                {progress && (
                  <span className="text-muted">
                    {' '}
                    · {Math.abs(progress.left) < 0.05 ? 'erreicht 🎉' : `noch ${formatKg(Math.abs(progress.left))} ${progress.left > 0 ? 'runter' : 'rauf'}`}
                  </span>
                )}
              </p>
              {progress && (
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${Math.round(progress.share * 100)}%` }} />
                </div>
              )}
            </>
          ) : (
            <p className="mt-1 text-[14px] text-muted">Optional – dann siehst du, wie viel vom Weg geschafft ist.</p>
          )}
        </section>

        {weights.length >= 2 && <WeightChart weights={weights} today={today} target={target} />}

        {weights.length > 0 && (
          <section>
            <h2 className="mb-1 px-1 text-[13px] font-semibold tracking-wide text-muted uppercase">Alle Einträge</h2>
            <ul className="flex flex-col overflow-hidden rounded-2xl bg-surface">
              {[...weights].reverse().map((w, i, list) => {
                const before = list[i + 1]
                return (
                  <li key={w.date} className="flex min-h-12 items-center gap-3 border-b border-line pl-4 last:border-0" data-weight-entry={w.date}>
                    <button type="button" onClick={() => setSheet(w.date)} className="flex min-w-0 flex-1 items-baseline justify-between gap-3 py-2 text-left">
                      <span className="text-[15px]">
                        {w.date === today ? 'Heute' : `${formatWeekdayShort(w.date)}, ${formatDayMonth(w.date)}`}
                      </span>
                      <span className="text-[16px] font-semibold tabular-nums">
                        {formatKg(w.kg)}
                        {before && <span className="ml-2 text-[13px] font-normal text-muted">{signedKg(Math.round((w.kg - before.kg) * 10) / 10)}</span>}
                      </span>
                    </button>
                    <button type="button" onClick={() => void remove(w)} aria-label={`Eintrag ${formatDayMonth(w.date)} löschen`} className="flex size-11 shrink-0 items-center justify-center text-[17px] text-muted">
                      ✕
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </main>

      <SheetLayer>
        {sheet && <BodyWeightSheet key={`bw-${sheet}`} date={sheet} today={today} initial={weights.find((w) => w.date === sheet)?.kg ?? initial} onClose={() => setSheet(null)} />}
      </SheetLayer>
    </div>
  )
}

/** Verlauf der letzten 90 Tage: Messpunkte, 7-Tage-Durchschnitt als Linie, Zielgewicht gestrichelt */
function WeightChart({ weights, today, target }: { weights: BodyWeight[]; today: DateStr; target?: number }) {
  const from = addDays(today, -89)
  const pts = weights.filter((w) => w.date >= from)
  if (pts.length < 2) return null
  const W = 320
  const H = 140
  const pad = 10
  const first = pts[0].date
  const span = Math.max(1, diffDays(first, pts.at(-1)!.date))
  const vals = [...pts.map((p) => p.kg), ...(target !== undefined ? [target] : [])]
  const min = Math.min(...vals) - 0.5
  const max = Math.max(...vals) + 0.5
  const x = (d: DateStr) => pad + (diffDays(first, d) / span) * (W - 2 * pad)
  const y = (v: number) => H - pad - ((v - min) / (max - min)) * (H - 2 * pad)
  const avg = pts.map((p) => ({ d: p.date, v: averageAt(weights, p.date) ?? p.kg }))
  const line = avg.map((a, i) => `${i ? 'L' : 'M'}${x(a.d).toFixed(1)},${y(a.v).toFixed(1)}`).join(' ')

  return (
    <section className="rounded-3xl bg-surface p-4" aria-label="Gewichtsverlauf">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[15px] font-semibold">Verlauf</h2>
        <span className="text-[13px] text-muted">Punkte: Messwerte · Linie: Ø 7 Tage</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label={`Von ${formatKg(pts[0].kg)} auf ${formatKg(pts.at(-1)!.kg)}`}>
        {target !== undefined && <line x1={pad} x2={W - pad} y1={y(target)} y2={y(target)} stroke="var(--accent)" strokeOpacity={0.6} strokeWidth={1.5} strokeDasharray="5 5" />}
        {pts.map((p) => (
          <circle key={p.date} cx={x(p.date)} cy={y(p.kg)} r={2.5} fill="var(--muted)" fillOpacity={0.7} />
        ))}
        <path d={line} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      <div className="mt-1 flex justify-between text-[12px] text-muted tabular-nums">
        <span>{formatDayMonth(pts[0].date)}</span>
        {target !== undefined && <span>Ziel {formatKg(target)}</span>}
        <span>{formatDayMonth(pts.at(-1)!.date)}</span>
      </div>
    </section>
  )
}
