import { navigate, paths } from '../app/router'
import { useFirstUse, useMeta } from '../db/hooks'

const DAY_MS = 86_400_000

/**
 * Sanfte Backup-Erinnerung: ohne Backup ab 14 Tagen Nutzung, sonst wenn das
 * letzte Backup älter als 30 Tage ist. Zählt jede Nutzung – auch wer nur
 * Training oder Ziele einträgt. (undefined = lädt noch → nichts zeigen)
 */
export function needsBackup(firstUse: number | null | undefined, lastBackupAt: number | null | undefined, now = Date.now()): boolean {
  if (lastBackupAt === undefined || firstUse === undefined || firstUse === null) return false
  if (lastBackupAt) return now - lastBackupAt > 30 * DAY_MS
  return now - firstUse > 14 * DAY_MS
}

/** Hinweis unten auf „Heute“ – führt in die Einstellungen zur Datensicherung */
export function BackupHint() {
  const lastBackupAt = useMeta<number>('lastBackupAt')
  const firstUse = useFirstUse()
  if (!needsBackup(firstUse, lastBackupAt)) return null
  return (
    <button
      type="button"
      onClick={() => navigate(paths.settings, { replace: true })}
      className="w-full rounded-2xl border border-dashed border-line px-4 py-3 text-left text-[14px] text-muted"
      data-backup-hint
    >
      {lastBackupAt ? 'Dein letztes Backup ist über einen Monat alt.' : 'Du hast noch kein Backup.'} <span className="font-semibold text-accent">Jetzt sichern ›</span>
    </button>
  )
}
