/**
 * Wochen-, Monats- und Jahresziele: frei formuliert, abhaken oder mit Zahl („3 × Gym“).
 * Eine Woche beginnt am Montag, ein Monat am Ersten, ein Jahr am 1. Januar – `period` ist dieser Tag.
 */
import { addDays, daysInMonth, diffDays, formatMonthYear, shiftMonth, startOfWeek, type DateStr } from './dates'
import type { PeriodGoal, PeriodScope } from './types'

export const PERIOD_TITLE_MAX = 120
export const PERIOD_UNIT_SUGGESTIONS = ['Mal', 'km', 'Seiten', 'Trainings', 'Stunden', 'Bücher', '€']

/** Beginn der Woche bzw. des Monats, in dem `day` liegt */
export const periodOf = (scope: PeriodScope, day: DateStr): DateStr =>
  scope === 'woche' ? startOfWeek(day) : scope === 'monat' ? `${day.slice(0, 7)}-01` : `${day.slice(0, 4)}-01-01`

export const shiftPeriod = (scope: PeriodScope, period: DateStr, n: number): DateStr =>
  scope === 'woche'
    ? addDays(period, 7 * n)
    : scope === 'monat'
      ? `${shiftMonth(period.slice(0, 7), n)}-01`
      : `${String(Number(period.slice(0, 4)) + n).padStart(4, '0')}-01-01`

/** Letzter Tag der Woche, des Monats bzw. des Jahres */
export const periodEnd = (scope: PeriodScope, period: DateStr): DateStr =>
  scope === 'woche' ? addDays(period, 6) : scope === 'monat' ? addDays(period, daysInMonth(period.slice(0, 7)) - 1) : `${period.slice(0, 4)}-12-31`

/** Texte je Zeitraum */
export const SCOPE_TEXT: Record<PeriodScope, { title: string; previous: string; next: string; goal: string; add: string; empty: string; question: string; planHint: string }> = {
  woche: {
    title: 'Diese Woche',
    previous: 'Letzte Woche',
    next: 'Nächste Woche',
    goal: 'Wochenziel',
    add: 'Wochenziel hinzufügen',
    empty: 'Noch kein Wochenziel. Was willst du bis Sonntag schaffen?',
    question: 'Was willst du diese Woche schaffen?',
    planHint: 'Wochenende ist Planungszeit: Was soll nächste Woche klappen?',
  },
  monat: {
    title: 'Dieser Monat',
    previous: 'Letzter Monat',
    next: 'Nächster Monat',
    goal: 'Monatsziel',
    add: 'Monatsziel hinzufügen',
    empty: 'Noch kein Monatsziel. Was soll dieser Monat bringen?',
    question: 'Was willst du diesen Monat schaffen?',
    planHint: 'Der Monat ist fast rum – leg schon fest, was der nächste bringen soll.',
  },
  jahr: {
    title: 'Dieses Jahr',
    previous: 'Letztes Jahr',
    next: 'Nächstes Jahr',
    goal: 'Jahresziel',
    add: 'Jahresziel hinzufügen',
    empty: 'Noch kein Jahresziel. Was soll am 31. Dezember geschafft sein?',
    question: 'Was willst du dieses Jahr schaffen?',
    planHint: 'Dezember: Zeit für die Jahresziele. Sie gelten ab dem 1. Januar.',
  },
}

export const PERIOD_SCOPES: PeriodScope[] = ['woche', 'monat', 'jahr']

/** Ab wie vielen Resttagen der nächste Zeitraum geplant werden kann (Wochenende, letzte Monatswoche, Dezember) */
const PLAN_AHEAD_DAYS: Record<PeriodScope, number> = { woche: 2, monat: 7, jahr: 31 }

/** Titel, bei denen das automatische Zählen der Trainingstage naheliegt */
export const looksLikeTraining = (title: string) => /\b(gym|training|trainieren|fitness|krafttraining|workout|studio|pumpen)\b/i.test(title)

/**
 * Automatische Ziele mit ihrem aktuellen Stand füllen: Trainingstage (Tage mit
 * mindestens einem Satz) bzw. abgehakte Tage einer Gewohnheit im jeweiligen
 * Zeitraum. Andere Ziele bleiben unverändert.
 */
export function withAutoAmounts(goals: PeriodGoal[], trainingDates: Iterable<DateStr>, habitDays: Map<string, Iterable<DateStr>> = new Map()): PeriodGoal[] {
  const dates = [...new Set(trainingDates)]
  return goals.map((g) => {
    if (!g.auto || g.target === undefined) return g
    const source = g.auto === 'training' ? dates : g.habitId ? [...new Set(habitDays.get(g.habitId) ?? [])] : []
    const end = periodEnd(g.scope, g.period)
    return { ...g, amount: source.filter((d) => d >= g.period && d <= end).length }
  })
}

/** Lässt sich der nächste Zeitraum schon planen? */
export const canPlanAhead = (scope: PeriodScope, today: DateStr) => daysLeftIn(scope, periodOf(scope, today), today) <= PLAN_AHEAD_DAYS[scope]

/** „KW 50“, „Januar 2027“, „2027“ – kurzer Name eines Zeitraums */
export function periodName(scope: PeriodScope, period: DateStr): string {
  if (scope === 'woche') return `KW ${isoWeek(period)}`
  return periodLabel(scope, period)
}

/** Verbleibende Tage einschließlich heute */
export const daysLeftIn = (scope: PeriodScope, period: DateStr, today: DateStr) => diffDays(today, periodEnd(scope, period)) + 1

export const isReached = (g: Pick<PeriodGoal, 'target' | 'amount' | 'done'>) =>
  g.target !== undefined ? (g.amount ?? 0) >= g.target - 1e-9 : g.done

/** Kalenderwoche nach ISO 8601 (Woche mit dem ersten Donnerstag ist KW 1) */
export function isoWeek(day: DateStr): number {
  const thursday = addDays(startOfWeek(day), 3)
  const jan1 = `${thursday.slice(0, 4)}-01-01`
  return Math.floor(diffDays(jan1, thursday) / 7) + 1
}

const fmtShort = (d: DateStr) => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.`

/** „KW 49 · 30.11.–6.12.“, „Dezember 2026“ bzw. „2026“ */
export function periodLabel(scope: PeriodScope, period: DateStr): string {
  if (scope === 'jahr') return period.slice(0, 4)
  if (scope === 'monat') return formatMonthYear(period)
  return `KW ${isoWeek(period)} · ${fmtShort(period)}–${fmtShort(periodEnd('woche', period))}`
}

/** Ziele eines Zeitraums, in ihrer Reihenfolge */
export const goalsIn = (goals: PeriodGoal[], scope: PeriodScope, period: DateStr) =>
  goals.filter((g) => g.scope === scope && g.period === period).sort((a, b) => a.order - b.order)

export function tally(goals: PeriodGoal[]): { reached: number; total: number } {
  return { reached: goals.filter(isReached).length, total: goals.length }
}

/** Zeiträume, in denen mindestens `min` Ziele standen und alle erreicht wurden (für Erfolge) */
export function perfectPeriods(goals: PeriodGoal[], scope: PeriodScope, min = 2): number {
  const by = new Map<DateStr, PeriodGoal[]>()
  for (const g of goals) {
    if (g.scope !== scope) continue
    by.set(g.period, [...(by.get(g.period) ?? []), g])
  }
  let n = 0
  for (const list of by.values()) if (list.length >= min && list.every(isReached)) n++
  return n
}

/** „2 / 3 Mal“ */
export function amountLabel(g: Pick<PeriodGoal, 'target' | 'amount' | 'unit'>): string {
  const f = (v: number) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(v)
  return `${f(g.amount ?? 0)} / ${f(g.target ?? 0)}${g.unit ? ` ${g.unit}` : ''}`
}
