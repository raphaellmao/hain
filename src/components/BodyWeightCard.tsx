import { useState } from 'react'
import { navigate, paths } from '../app/router'
import { useBodyWeights } from '../db/hooks'
import { formatKg, signedKg, weightTrend } from '../domain/bodyWeight'
import type { DateStr } from '../domain/dates'
import { BodyWeightSheet } from './BodyWeightSheet'
import { SheetLayer } from './SheetLayer'
import { IconChevronRight, IconPlus } from './icons'

/** Im Training: aktuelles Körpergewicht mit Trend, „+“ trägt direkt für heute ein */
export function BodyWeightCard({ today }: { today: DateStr }) {
  const weights = useBodyWeights()
  const [open, setOpen] = useState(false)
  if (!weights) return null
  const trend = weightTrend(weights, today)
  const todayKg = weights.find((w) => w.date === today)?.kg

  return (
    <div className="flex items-stretch overflow-hidden rounded-2xl bg-surface" data-weight-card>
      <button type="button" onClick={() => navigate(paths.gewicht)} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left">
        <span className="text-[24px]" aria-hidden>
          ⚖️
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold">{trend ? formatKg(trend.last.kg) : 'Körpergewicht'}</span>
          <span className="block truncate text-[13px] text-muted tabular-nums">
            {trend
              ? trend.change !== null
                ? `${signedKg(trend.change)} in ${trend.days} Tagen · Ø ${formatKg(trend.avg)}`
                : `Ø 7 Tage ${formatKg(trend.avg)}`
              : 'Noch nichts eingetragen'}
          </span>
        </span>
        <IconChevronRight width={18} height={18} className="shrink-0 text-muted" />
      </button>
      <button type="button" onClick={() => setOpen(true)} aria-label={todayKg ? 'Heutiges Gewicht ändern' : 'Gewicht für heute eintragen'} className="flex w-14 shrink-0 items-center justify-center border-l border-line text-accent">
        <IconPlus width={22} height={22} />
      </button>
      <SheetLayer>{open && <BodyWeightSheet key="bw" date={today} today={today} initial={todayKg ?? trend?.last.kg ?? 75} onClose={() => setOpen(false)} />}</SheetLayer>
    </div>
  )
}
