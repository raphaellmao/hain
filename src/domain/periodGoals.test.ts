import { describe, expect, it } from 'vitest'
import { amountLabel, daysLeftIn, isReached, isoWeek, perfectPeriods, periodEnd, periodLabel, periodOf, shiftPeriod } from './periodGoals'
import type { PeriodGoal } from './types'

const goal = (p: Partial<PeriodGoal>): PeriodGoal => ({
  id: Math.random().toString(),
  title: 'x',
  scope: 'woche',
  period: '2026-11-30',
  done: false,
  order: 1,
  deleted: false,
  createdAt: 0,
  updatedAt: 0,
  ...p,
})

describe('Zeiträume', () => {
  it('Woche ab Montag, Monat ab dem Ersten', () => {
    expect(periodOf('woche', '2026-12-05')).toBe('2026-11-30')
    expect(periodOf('monat', '2026-12-05')).toBe('2026-12-01')
    expect(shiftPeriod('woche', '2026-11-30', -1)).toBe('2026-11-23')
    expect(shiftPeriod('monat', '2026-01-01', -1)).toBe('2025-12-01')
    expect(periodEnd('monat', '2027-02-01')).toBe('2027-02-28')
  })
  it('verbleibende Tage einschließlich heute', () => {
    expect(daysLeftIn('woche', '2026-11-30', '2026-12-05')).toBe(2)
    expect(daysLeftIn('monat', '2026-12-01', '2026-12-31')).toBe(1)
  })
  it('Kalenderwoche nach ISO', () => {
    expect(isoWeek('2026-12-05')).toBe(49)
    expect(isoWeek('2027-01-01')).toBe(53)
    expect(isoWeek('2026-01-01')).toBe(1)
    expect(periodLabel('woche', '2026-11-30')).toBe('KW 49 · 30.11.–6.12.')
    expect(periodLabel('monat', '2026-12-01')).toBe('Dezember 2026')
    expect(periodLabel('jahr', '2026-01-01')).toBe('2026')
  })

  it('Jahre', () => {
    expect(periodOf('jahr', '2026-12-05')).toBe('2026-01-01')
    expect(shiftPeriod('jahr', '2026-01-01', -1)).toBe('2025-01-01')
    expect(shiftPeriod('jahr', '2026-01-01', 1)).toBe('2027-01-01')
    expect(periodEnd('jahr', '2026-01-01')).toBe('2026-12-31')
    expect(daysLeftIn('jahr', '2026-01-01', '2026-12-05')).toBe(27)
    expect(daysLeftIn('jahr', '2028-01-01', '2028-01-01')).toBe(366)
  })
})

describe('Erreicht', () => {
  it('abhaken oder Zahl erreichen', () => {
    expect(isReached(goal({ done: true }))).toBe(true)
    expect(isReached(goal({ target: 3, amount: 2 }))).toBe(false)
    expect(isReached(goal({ target: 3, amount: 3 }))).toBe(true)
    expect(amountLabel({ target: 3, amount: 2, unit: 'Mal' })).toBe('2 / 3 Mal')
  })
  it('perfekte Zeiträume brauchen mindestens zwei Ziele', () => {
    const list = [
      goal({ done: true }),
      goal({ target: 2, amount: 2 }),
      goal({ period: '2026-11-23', done: true }),
      goal({ period: '2026-11-16', done: true }),
      goal({ period: '2026-11-16', done: false }),
    ]
    expect(perfectPeriods(list, 'woche')).toBe(1)
    expect(perfectPeriods(list, 'woche', 1)).toBe(2)
  })
})
