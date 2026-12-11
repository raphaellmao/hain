import { describe, expect, it } from 'vitest'
import { amountLabel, canPlanAhead, daysLeftIn, isReached, isoWeek, looksLikeTraining, perfectPeriods, periodEnd, periodLabel, periodName, periodOf, shiftPeriod, withAutoAmounts } from './periodGoals'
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

  it('Vorausplanen: Wochenende, letzte Monatswoche, Dezember', () => {
    // 2026-12-05 ist ein Samstag, 2026-12-04 ein Freitag
    expect(canPlanAhead('woche', '2026-12-05')).toBe(true)
    expect(canPlanAhead('woche', '2026-12-06')).toBe(true)
    expect(canPlanAhead('woche', '2026-12-04')).toBe(false)
    expect(canPlanAhead('monat', '2026-12-25')).toBe(true)
    expect(canPlanAhead('monat', '2026-12-24')).toBe(false)
    expect(canPlanAhead('jahr', '2026-12-01')).toBe(true)
    expect(canPlanAhead('jahr', '2026-11-30')).toBe(false)
    expect(periodName('woche', '2026-12-07')).toBe('KW 50')
    expect(periodName('monat', '2027-01-01')).toBe('Januar 2027')
    expect(periodName('jahr', '2027-01-01')).toBe('2027')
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

describe('Automatisch gezählte Ziele', () => {
  it('zählt Trainingstage im Zeitraum, jeder Tag nur einmal', () => {
    const gym = goal({ title: 'Gym', target: 3, unit: 'Mal', auto: 'training' })
    const monat = goal({ title: 'Training', scope: 'monat', period: '2026-12-01', target: 12, auto: 'training' })
    const hand = goal({ title: 'Laufen', target: 3, amount: 1 })
    const dates = ['2026-11-29', '2026-11-30', '2026-11-30', '2026-12-02', '2026-12-06', '2026-12-07']
    const [a, b, c] = withAutoAmounts([gym, monat, hand], dates)
    // Woche 30.11.–6.12.: 30.11., 2.12., 6.12. → 3 (der 29.11. und 7.12. liegen außerhalb)
    expect(a.amount).toBe(3)
    expect(isReached(a)).toBe(true)
    // Dezember: 2., 6., 7. → 3
    expect(b.amount).toBe(3)
    expect(c).toBe(hand)
  })
  it('erkennt Titel, die nach Training klingen', () => {
    expect(looksLikeTraining('Gym')).toBe(true)
    expect(looksLikeTraining('3× Training')).toBe(true)
    expect(looksLikeTraining('Krafttraining')).toBe(true)
    expect(looksLikeTraining('Steuererklärung')).toBe(false)
    expect(looksLikeTraining('Buch lesen')).toBe(false)
  })
})

describe('Ziele zählen Gewohnheiten', () => {
  it('zählt abgehakte Tage der gewählten Gewohnheit im Zeitraum', () => {
    const lesen = goal({ title: 'Lesen', target: 5, auto: 'habit', habitId: 'h-lesen' })
    const ohne = goal({ title: 'Kaputt', target: 5, auto: 'habit' })
    const days = new Map([['h-lesen', ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-01', '2026-12-06', '2026-12-07']]])
    const [a, b] = withAutoAmounts([lesen, ohne], [], days)
    // Woche 30.11.–6.12.: 30.11., 1.12., 6.12.
    expect(a.amount).toBe(3)
    expect(b.amount).toBe(0)
  })
})
