import { describe, expect, it } from 'vitest'
import { averageAt, cleanKg, formatKg, signedKg, sortedWeights, targetProgress, weightTrend } from './bodyWeight'
import type { BodyWeight } from './types'

const w = (date: string, kg: number, deleted = false): BodyWeight => ({ id: date, date, kg, deleted, updatedAt: 1 })

describe('Körpergewicht', () => {
  it('Eingabe säubern: eine Nachkommastelle, plausibler Bereich', () => {
    expect(cleanKg(82.46)).toBe(82.5)
    expect(cleanKg(10)).toBeNull()
    expect(cleanKg(Number.NaN)).toBeNull()
  })

  it('7-Tage-Durchschnitt glättet Ausreißer, gelöschte zählen nicht', () => {
    const list = sortedWeights([w('2026-12-10', 82), w('2026-12-04', 84), w('2026-12-08', 83), w('2026-12-09', 90, true)])
    expect(list.map((x) => x.date)).toEqual(['2026-12-04', '2026-12-08', '2026-12-10'])
    expect(averageAt(list, '2026-12-10')).toBe(83)
    // 3.12. bis 9.12.: nur 84 und 83
    expect(averageAt(list, '2026-12-09')).toBe(83.5)
    expect(averageAt(list, '2026-11-01')).toBeNull()
  })

  it('Trend: Durchschnitt heute gegen vor 30 Tagen, sonst gegen vor 7', () => {
    const list = [w('2026-11-08', 86), w('2026-11-10', 85.6), w('2026-12-08', 83), w('2026-12-10', 82.6)]
    expect(weightTrend(list, '2026-12-10')).toMatchObject({ avg: 82.8, change: -3, days: 30 })
    const kurz = [w('2026-12-02', 84), w('2026-12-10', 83)]
    expect(weightTrend(kurz, '2026-12-10')).toMatchObject({ avg: 83, change: -1, days: 7 })
    expect(weightTrend([w('2026-12-10', 80)], '2026-12-10')).toMatchObject({ change: null })
    expect(weightTrend([], '2026-12-10')).toBeNull()
  })

  it('Zielgewicht: Anteil des Wegs und Rest', () => {
    expect(targetProgress([w('2026-11-01', 90), w('2026-12-01', 85)], 80)).toEqual({ share: 0.5, left: 5 })
    // Zunehmen geht genauso
    expect(targetProgress([w('2026-11-01', 70), w('2026-12-01', 73)], 76)).toEqual({ share: 0.5, left: -3 })
  })

  it('Anzeige', () => {
    expect(formatKg(82.4)).toBe('82,4 kg')
    expect(signedKg(-0.8)).toBe('−0,8 kg')
    expect(signedKg(1.2)).toBe('+1,2 kg')
  })
})
