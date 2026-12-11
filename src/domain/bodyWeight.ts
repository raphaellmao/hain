/**
 * Körpergewicht: ein Wert pro Tag. Weil das Gewicht von Tag zu Tag stark schwankt
 * (Wasser, Essen, Uhrzeit), zählt für Trends der gleitende 7-Tage-Durchschnitt.
 * Gespeichert werden nur die Messwerte – alles andere wird berechnet.
 */
import { addDays, type DateStr } from './dates'
import type { BodyWeight } from './types'

export const BODY_MIN = 25
export const BODY_MAX = 350
export const BODY_STEP = 0.1

/** Auf eine Nachkommastelle, im erlaubten Bereich – sonst null */
export function cleanKg(v: number): number | null {
  if (!Number.isFinite(v)) return null
  const r = Math.round(v * 10) / 10
  return r >= BODY_MIN && r <= BODY_MAX ? r : null
}

/** Messwerte ohne gelöschte, ältester zuerst */
export const sortedWeights = (list: BodyWeight[]) => list.filter((w) => !w.deleted).sort((a, b) => a.date.localeCompare(b.date))

/** Durchschnitt der Werte in den 7 Tagen bis einschließlich `day` (null ohne Werte) */
export function averageAt(sorted: BodyWeight[], day: DateStr, days = 7): number | null {
  const from = addDays(day, -(days - 1))
  const vals = sorted.filter((w) => w.date >= from && w.date <= day).map((w) => w.kg)
  return vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null
}

export interface WeightTrend {
  /** letzter Messwert */
  last: BodyWeight
  /** 7-Tage-Durchschnitt heute */
  avg: number
  /** Veränderung des Durchschnitts gegenüber vor `days` Tagen (null, wenn es damals keinen gab) */
  change: number | null
  days: number
}

/** Stand und Trend: Durchschnitt heute gegen Durchschnitt vor 30 (bzw. 7) Tagen */
export function weightTrend(list: BodyWeight[], today: DateStr): WeightTrend | null {
  const sorted = sortedWeights(list)
  const last = sorted.at(-1)
  if (!last) return null
  const avg = averageAt(sorted, today) ?? last.kg
  for (const days of [30, 7]) {
    const then = averageAt(sorted, addDays(today, -days))
    if (then !== null) return { last, avg, change: Math.round((avg - then) * 10) / 10, days }
  }
  return { last, avg, change: null, days: 30 }
}

/** Fortschritt zum Zielgewicht: Anteil des Wegs vom ersten Messwert aus (0–1) und Rest in kg */
export function targetProgress(list: BodyWeight[], target: number): { share: number; left: number } | null {
  const sorted = sortedWeights(list)
  const first = sorted[0]
  const last = sorted.at(-1)
  if (!first || !last) return null
  const total = first.kg - target
  const left = Math.round((last.kg - target) * 10) / 10
  if (Math.abs(total) < 0.05) return { share: 1, left }
  return { share: Math.min(1, Math.max(0, (first.kg - last.kg) / total)), left }
}

const fmt = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
/** „82,4 kg“ */
export const formatKg = (kg: number) => `${fmt.format(kg)} kg`
/** „−0,8 kg“ / „+1,2 kg“ / „±0,0 kg“ */
export const signedKg = (kg: number) => `${kg > 0 ? '+' : kg < 0 ? '−' : '±'}${fmt.format(Math.abs(kg))} kg`
