import { describe, expect, it } from 'vitest'
import { needsBackup } from './BackupHint'

const DAY = 86_400_000
const NOW = Date.UTC(2026, 11, 6, 12)

describe('Backup-Erinnerung', () => {
  it('ohne Backup erst nach 14 Tagen Nutzung – egal womit', () => {
    expect(needsBackup(NOW - 13 * DAY, null, NOW)).toBe(false)
    expect(needsBackup(NOW - 15 * DAY, null, NOW)).toBe(true)
  })
  it('mit Backup nach 30 Tagen erneut', () => {
    expect(needsBackup(NOW - 100 * DAY, NOW - 29 * DAY, NOW)).toBe(false)
    expect(needsBackup(NOW - 100 * DAY, NOW - 31 * DAY, NOW)).toBe(true)
  })
  it('nichts angelegt oder lädt noch → kein Hinweis', () => {
    expect(needsBackup(null, null, NOW)).toBe(false)
    expect(needsBackup(undefined, null, NOW)).toBe(false)
    expect(needsBackup(NOW - 100 * DAY, undefined, NOW)).toBe(false)
  })
})
