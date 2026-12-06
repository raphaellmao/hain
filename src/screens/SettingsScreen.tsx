import { useEffect, useRef, useState, type ReactNode } from 'react'
import { saveSettings } from '../db/repo'
import { DENSITIES } from '../domain/types'
import { useAbsences, useArchivedHabits, useMeta, useSettings, useToday } from '../db/hooks'
import { goBack, navigate, paths } from '../app/router'
import { IconChevronLeft } from '../components/icons'
import { formatRange, phaseOf, sortAbsences } from '../domain/absence'
import { reasonInfo } from '../domain/excuse'
import { openAbsenceSheet } from '../lib/absenceSheet'
import { openShareSheet } from '../lib/shareSheet'
import { BACKUP_MAX_BYTES, BackupError, exportBackup, parseBackup, restoreBackup } from '../db/backup'
import { confirmDialog } from '../lib/confirm'
import { showToast } from '../lib/toast'
import { isIos, isStandalone, promptInstall, useCanInstall } from '../lib/install'

export function SettingsScreen() {
  const settings = useSettings()
  const lastBackupAt = useMeta<number>('lastBackupAt')
  const canInstall = useCanInstall()
  const fileInput = useRef<HTMLInputElement>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null))
  }, [])

  async function onExport() {
    try {
      await exportBackup()
    } catch {
      showToast('Export fehlgeschlagen', '⚠️')
    }
  }

  async function onImportFile(file: File) {
    try {
      // Riesige Dateien gar nicht erst einlesen – das würde das Handy einfrieren
      if (file.size > BACKUP_MAX_BYTES) throw new BackupError('Die Datei ist zu groß für ein Hain-Backup.')
      const backup = parseBackup(await file.text())
      const ok = await confirmDialog({
        title: 'Backup einspielen?',
        message: `Alle aktuellen Daten werden ersetzt durch ${plural(backup.habits.length, 'Gewohnheit', 'Gewohnheiten')} mit ${plural(
          backup.checkins.length,
          'abgehaktem Tag',
          'abgehakten Tagen',
        )}${backup.dayEntries.length ? `, ${plural(backup.dayEntries.length, 'Notiz', 'Notizen')}` : ''}${
          backup.todos.length ? `, ${plural(backup.todos.length, 'To-do', 'To-dos')}` : ''
        }${backup.absences.length ? `, ${plural(backup.absences.length, 'Abwesenheit', 'Abwesenheiten')}` : ''}${
          backup.exportedAt ? ` (Stand ${new Date(backup.exportedAt).toLocaleDateString('de-DE')})` : ''
        }.`,
        confirm: 'Ersetzen',
        danger: true,
      })
      if (!ok) return
      await restoreBackup(backup)
      showToast('Backup eingespielt', '✓')
    } catch (e) {
      showToast(e instanceof BackupError ? e.message : 'Die Datei konnte nicht gelesen werden.', '⚠️', 4500)
    }
  }

  const backupAge = lastBackupAt ? Math.floor((Date.now() - lastBackupAt) / 86_400_000) : null
  const backupText =
    backupAge === null ? 'Noch kein Backup' : backupAge === 0 ? 'Letztes Backup: heute' : `Letztes Backup: vor ${backupAge} ${backupAge === 1 ? 'Tag' : 'Tagen'}`
  const standalone = isStandalone()

  return (
    <div className="pb-nav">
      <header className="px-safe pt-safe">
        <button type="button" onClick={() => goBack(paths.today)} className="-ml-2 flex h-11 items-center gap-0.5 pr-3 text-[17px] font-medium text-accent">
          <IconChevronLeft width={22} height={22} />
          Zurück
        </button>
        <h1 className="pb-4 text-[32px] font-bold leading-tight">Einstellungen</h1>
      </header>

      <main className="px-safe flex flex-col gap-6">
        {!standalone && (
          <Section title="Als App installieren">
            <div className="rounded-2xl bg-surface p-4 text-[15px] leading-snug">
              {canInstall ? (
                <>
                  <p>Installiert startet Hain wie eine App vom Startbildschirm – ohne Browserleiste und auch offline.</p>
                  <button
                    type="button"
                    onClick={promptInstall}
                    className="mt-3 h-12 w-full rounded-2xl bg-accent text-[16px] font-semibold text-accent-ink"
                  >
                    Zum Startbildschirm hinzufügen
                  </button>
                </>
              ) : isIos() ? (
                <p>
                  In Safari unten auf <b>Teilen</b> <ShareIcon /> tippen, dann <b>„Zum Home-Bildschirm“</b>. Erst dann bleiben
                  deine Daten dauerhaft gespeichert.
                </p>
              ) : (
                <p>Im Browsermenü „App installieren“ bzw. „Zum Startbildschirm hinzufügen“ wählen.</p>
              )}
            </div>
          </Section>
        )}

        <Section
          title="Datensicherung"
          hint="Alle Daten liegen nur auf diesem Gerät. Ein Backup schützt vor Handyverlust – und bringt die Daten auf ein neues Gerät. Die Datei enthält alles im Klartext, auch Notizen und Stimmung: am besten in iCloud Drive oder „Auf meinem iPhone“ sichern, nicht in Chats verschicken."
        >
          <div className="rounded-2xl bg-surface">
            <p className={`px-4 pt-3 text-[14px] ${backupAge === null || backupAge > 30 ? 'text-warn' : 'text-muted'}`}>{backupText}</p>
            <div className="grid grid-cols-2 gap-2 p-3">
              <button type="button" onClick={onExport} className="h-12 rounded-xl bg-accent text-[16px] font-semibold text-accent-ink">
                Exportieren
              </button>
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                className="h-12 rounded-xl bg-surface-2 text-[16px] font-semibold"
              >
                Importieren
              </button>
            </div>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = '' // dieselbe Datei erneut wählbar
                if (f) onImportFile(f)
              }}
            />
          </div>
          {persisted !== null && (
            <p className="mt-1.5 px-1 text-[13px] text-muted">
              Speicher: {persisted ? 'dauerhaft – der Browser löscht die Daten nicht von selbst.' : 'nicht dauerhaft geschützt. Als App installieren hilft.'}
            </p>
          )}
        </Section>

        <Section title="Gewohnheiten">
          <HabitsLink />
        </Section>

        <Section title="Teilen">
          <div className="flex flex-col gap-2">
            <LinkRow emoji="📲" title="Hain weitergeben" detail="QR-Code und Link – deine Daten bleiben bei dir" onClick={() => openShareSheet('app')} />
            <LinkRow emoji="🖼️" title="Garten als Bild" detail="Zum Teilen oder Aufheben" onClick={() => openShareSheet('garten')} />
          </div>
        </Section>

        <Section title="Abwesenheit" hint="Urlaub, Lehrgang, Übung: einmal von–bis eintragen, und die Gewohnheiten pausieren – nichts welkt.">
          <Absences />
        </Section>

        <Section title="Darstellung" hint="Kompakt zeigt mehr Gewohnheiten und To-dos auf einmal, Groß ist leichter zu lesen. Auch direkt auf der To-do-Seite umschaltbar.">
          <div className="grid grid-cols-3 gap-1 rounded-2xl bg-surface p-1" role="radiogroup" aria-label="Anzeigegröße">
            {DENSITIES.map((d) => (
              <button
                key={d.value}
                type="button"
                role="radio"
                aria-checked={settings.density === d.value}
                onClick={() => saveSettings({ density: d.value })}
                className={`h-11 rounded-xl text-[15px] font-medium transition-colors ${settings.density === d.value ? 'bg-ink text-bg' : 'text-muted'}`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </Section>

        <Section title="Training" hint="Nach jedem eingetragenen Satz läuft die Pause herunter (Standard 90 s). Mit −15/+15 angepasst, merkt sich jede Übung ihre eigene Pause.">
          <div className="overflow-hidden rounded-2xl bg-surface">
            <label className="flex min-h-12 items-center justify-between gap-3 border-b border-line px-4">
              <span className="text-[16px]">Pausen-Timer nach jedem Satz</span>
              <input type="checkbox" checked={settings.restTimer} onChange={(e) => void saveSettings({ restTimer: e.target.checked })} className="size-5 accent-[var(--accent)]" />
            </label>
            <label className={`flex min-h-12 items-center justify-between gap-3 px-4 ${settings.restTimer ? '' : 'opacity-40'}`}>
              <span className="text-[16px]">
                Ton am Ende der Pause
                <span className="block text-[13px] text-muted">Auf dem iPhone nur bei offener App und ohne Stummschalter</span>
              </span>
              <input type="checkbox" checked={settings.restSound} disabled={!settings.restTimer} onChange={(e) => void saveSettings({ restSound: e.target.checked })} className="size-5 accent-[var(--accent)]" />
            </label>
          </div>
        </Section>

        <Section
          title="Tageswechsel"
          hint="Bis zu dieser Uhrzeit zählt ein Haken noch für den Vortag – praktisch bei Spät- und Nachtdienst."
        >
          <div className="grid grid-cols-5 gap-1 rounded-2xl bg-surface p-1">
            {[0, 1, 2, 3, 4].map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => saveSettings({ dayStartHour: h })}
                aria-pressed={settings.dayStartHour === h}
                className={`h-11 rounded-xl text-[15px] font-medium tabular-nums transition-colors ${
                  settings.dayStartHour === h ? 'bg-ink text-bg' : 'text-muted'
                }`}
              >
                {h}:00
              </button>
            ))}
          </div>
        </Section>

        <section className="px-1 text-[13px] text-muted">
          <p>Hain · Version {__APP_VERSION__}</p>
          <p className="mt-1">Kein Konto, kein Server – alles bleibt auf diesem Gerät.</p>
        </section>
      </main>
    </div>
  )
}

function LinkRow({ emoji, title, detail, onClick }: { emoji: string; title: string; detail: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-surface px-4 py-2 text-left">
      <span className="text-[22px] leading-none" aria-hidden>
        {emoji}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-medium">{title}</span>
        <span className="block text-[13px] text-muted">{detail}</span>
      </span>
      <span className="text-muted" aria-hidden>
        ›
      </span>
    </button>
  )
}

function HabitsLink() {
  const archived = useArchivedHabits()
  return (
    <button
      type="button"
      onClick={() => navigate(paths.habits)}
      className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-2 text-left"
    >
      <span>
        <span className="block text-[16px] font-medium">Reihenfolge, Routinen & Archiv</span>
        <span className="block text-[13px] text-muted">
          {archived?.length ? `${archived.length} im Archiv` : 'Sortieren, Gewohnheiten aneinanderketten, Pausiertes zurückholen'}
        </span>
      </span>
      <span className="text-muted" aria-hidden>
        ›
      </span>
    </button>
  )
}

const PHASE_LABEL = { laeuft: 'läuft', geplant: 'geplant', vorbei: 'vorbei' } as const

/** Laufende und geplante Abwesenheiten, dazu die letzten vergangenen */
function Absences() {
  const absences = useAbsences()
  const today = useToday()
  if (!absences) return null
  const sorted = sortAbsences(absences, today)
  const shown = [...sorted.filter((a) => phaseOf(a, today) !== 'vorbei'), ...sorted.filter((a) => phaseOf(a, today) === 'vorbei').slice(0, 3)]

  return (
    <div className="rounded-2xl bg-surface">
      {shown.map((a) => {
        const r = reasonInfo(a.reason)
        const phase = phaseOf(a, today)
        return (
          <button
            key={a.id}
            type="button"
            onClick={() => openAbsenceSheet({ absence: a })}
            className={`flex min-h-14 w-full items-center gap-3 border-b border-line px-4 py-2 text-left ${phase === 'vorbei' ? 'opacity-60' : ''}`}
          >
            <span className="text-[22px] leading-none" aria-hidden>
              {r.emoji}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-medium">
                {r.label}
                {a.note && ` · ${a.note}`}
              </span>
              <span className="block text-[13px] text-muted">
                {formatRange(a.from, a.to)} · {a.habitIds ? `${a.habitIds.length} ${a.habitIds.length === 1 ? 'Gewohnheit' : 'Gewohnheiten'}` : 'alle Gewohnheiten'}
              </span>
            </span>
            <span className={`shrink-0 text-[12px] font-semibold ${phase === 'laeuft' ? 'text-accent' : 'text-muted'}`}>{PHASE_LABEL[phase]}</span>
          </button>
        )
      })}
      <button type="button" onClick={() => openAbsenceSheet()} className="flex h-12 w-full items-center px-4 text-[16px] font-semibold text-accent">
        + Abwesenheit planen
      </button>
    </div>
  )
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-1.5 px-1 text-[13px] font-semibold tracking-wide text-muted uppercase">{title}</h2>
      {children}
      {hint && <p className="mt-1.5 px-1 text-[13px] text-muted">{hint}</p>}
    </section>
  )
}

/** iOS-Teilen-Symbol (Quadrat mit Pfeil nach oben) */
function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" className="inline -mt-1" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-label="Teilen-Symbol">
      <path d="M12 3v12M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
    </svg>
  )
}
