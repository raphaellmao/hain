import { useMemo, useState } from 'react'
import { BottomSheet } from './BottomSheet'
import { applyPlan } from '../db/goalsRepo'
import { buildPlanPrompt, goalProgress, parsePlan, planToText, PLAN_MARKER, PLAN_TEXT_MAX } from '../domain/bigGoals'
import type { DateStr } from '../domain/dates'
import type { BigGoal } from '../domain/types'
import { celebrate } from '../lib/haptics'
import { showToast } from '../lib/toast'

/** 'claude': neu planen · 'ueberarbeiten': bestehenden Plan mit Claude anpassen · 'text': von Hand */
export type PlanMode = 'claude' | 'ueberarbeiten' | 'text'

const TEMPLATE = `${PLAN_MARKER}
## Erste Etappe | bis 2027-03-31
- Ersten Auftrag hier eintragen
- Zweiten Auftrag hier eintragen
## Zweite Etappe
- Auftrag`

/**
 * Plan mit Claude erarbeiten – ohne Server: Hain baut die Anfrage, die geht per
 * Teilen-Menü (oder Zwischenablage) in die Claude-App, und Claudes Antwort kommt
 * auf demselben Weg zurück. Im Modus „text“ derselbe Plan zum Bearbeiten von Hand.
 */
export function PlanSheet({ goal, mode, today, onClose }: { goal: BigGoal; mode: PlanMode; today: DateStr; onClose: () => void }) {
  const hasPlan = goal.milestones.length > 0
  const [answer, setAnswer] = useState(mode === 'text' ? (hasPlan ? planToText(goal.milestones) : TEMPLATE) : '')
  const [showPrompt, setShowPrompt] = useState(false)
  const prompt = useMemo(() => buildPlanPrompt(goal, today, mode === 'ueberarbeiten'), [goal, today, mode])
  const parsed = useMemo(() => parsePlan(answer), [answer])
  const count = parsed ? parsed.reduce((n, m) => n + m.tasks.length, 0) : 0
  const doneBefore = goalProgress(goal).done
  const canShare = typeof navigator.share === 'function'

  async function send() {
    if (canShare) {
      try {
        await navigator.share({ text: prompt })
        return
      } catch (e) {
        if ((e as Error).name === 'AbortError') return
      }
    }
    await copy()
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt)
      showToast('Anfrage kopiert – jetzt in Claude einfügen', '📋', 3500)
    } catch {
      setShowPrompt(true)
      showToast('Kopieren ging nicht – bitte den Text markieren', '⚠️')
    }
  }

  async function paste() {
    try {
      const text = await navigator.clipboard.readText()
      if (text.trim()) setAnswer(text.slice(0, PLAN_TEXT_MAX))
      else showToast('Die Zwischenablage ist leer', '📋')
    } catch {
      showToast('Einfügen ging nicht – lange ins Feld drücken und „Einsetzen“ wählen', '⚠️', 4200)
    }
  }

  async function save() {
    if (!parsed) return
    await applyPlan(goal.id, parsed)
    celebrate()
    showToast(mode === 'text' ? 'Plan gespeichert' : `Plan übernommen: ${count} Aufträge`, '🗺️')
    onClose()
  }

  const title = mode === 'text' ? 'Plan bearbeiten' : mode === 'ueberarbeiten' ? 'Plan mit Claude überarbeiten' : 'Plan mit Claude erarbeiten'

  return (
    <BottomSheet
      labelledBy="plan-title"
      onClose={onClose}
      footer={
        <button
          type="button"
          onClick={() => void save()}
          disabled={!parsed}
          className="h-13 w-full rounded-2xl bg-accent text-[17px] font-semibold text-accent-ink transition-opacity disabled:opacity-40"
        >
          {mode === 'text' ? 'Speichern' : parsed ? `Plan übernehmen (${count} Aufträge)` : 'Plan übernehmen'}
        </button>
      }
    >
      <h2 id="plan-title" className="text-[22px] font-bold leading-tight">
        {title}
      </h2>

      {mode !== 'text' && (
        <>
          <Step n={1} title="Anfrage an Claude schicken">
            <p className="text-[14px] leading-snug text-muted">
              {canShare ? 'Im Teilen-Menü die Claude-App wählen.' : 'Kopieren und in Claude einfügen.'} Claude stellt dir vielleicht erst ein paar Fragen – antworte einfach dort. Am Ende
              kommt der Plan als Block, der mit <b className="font-semibold text-ink">{PLAN_MARKER}</b> beginnt.
            </p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => void send()} className="h-12 flex-1 rounded-2xl bg-ink text-[16px] font-semibold text-bg">
                {canShare ? 'An Claude senden' : 'Anfrage kopieren'}
              </button>
              {canShare && (
                <button type="button" onClick={() => void copy()} className="h-12 rounded-2xl bg-surface-2 px-4 text-[16px] font-medium">
                  Kopieren
                </button>
              )}
            </div>
            <div className="mt-2 flex items-center justify-between">
              <button type="button" onClick={() => setShowPrompt((v) => !v)} aria-expanded={showPrompt} className="h-9 text-[14px] font-medium text-accent">
                {showPrompt ? 'Anfrage ausblenden' : 'Anfrage ansehen'}
              </button>
              <a href="https://claude.ai/new" target="_blank" rel="noreferrer" className="h-9 text-[14px] leading-9 font-medium text-accent">
                claude.ai öffnen ↗
              </a>
            </div>
            {showPrompt && (
              <pre className="mt-1 max-h-56 overflow-auto rounded-2xl bg-surface-2 p-3 text-[12px] leading-snug whitespace-pre-wrap select-all">{prompt}</pre>
            )}
          </Step>
          <Step n={2} title="Claudes Antwort hier einfügen">
            <button type="button" onClick={() => void paste()} className="h-12 w-full rounded-2xl bg-surface-2 text-[16px] font-semibold">
              📋 Aus der Zwischenablage einfügen
            </button>
          </Step>
        </>
      )}

      <textarea
        value={answer}
        onChange={(e) => setAnswer(e.target.value)}
        maxLength={PLAN_TEXT_MAX}
        rows={mode === 'text' ? 12 : 5}
        aria-label={mode === 'text' ? 'Plan' : 'Antwort von Claude'}
        placeholder={mode === 'text' ? '' : 'Oder die Antwort von Claude hier hineinkopieren …'}
        className="mt-3 w-full rounded-2xl bg-surface-2 p-3 font-mono text-[13px] leading-snug outline-none placeholder:font-sans placeholder:text-muted focus:ring-2 focus:ring-accent"
      />
      {mode === 'text' && (
        <p className="mt-1.5 px-1 text-[13px] leading-snug text-muted">
          „## “ beginnt eine Etappe (optional „| bis JJJJ-MM-TT“), „- “ einen Auftrag, „- [x] “ einen erledigten.
        </p>
      )}

      {answer.trim() !== '' && (
        <div className="mt-3 rounded-2xl bg-surface-2 p-3" aria-live="polite">
          {parsed ? (
            <>
              <p className="text-[14px] font-semibold text-accent">
                ✓ {parsed.length} {parsed.length === 1 ? 'Etappe' : 'Etappen'} · {count} {count === 1 ? 'Auftrag' : 'Aufträge'} erkannt
              </p>
              <ol className="mt-1.5 flex flex-col gap-1 text-[14px]">
                {parsed.map((m, i) => (
                  <li key={i} className="flex justify-between gap-2">
                    <span className="min-w-0 truncate">
                      {i + 1}. {m.title}
                    </span>
                    <span className="shrink-0 text-muted tabular-nums">{m.tasks.length}</span>
                  </li>
                ))}
              </ol>
              {doneBefore > 0 && <p className="mt-1.5 text-[13px] text-muted">Erledigte Aufträge mit gleichem Text bleiben erledigt.</p>}
            </>
          ) : (
            <p className="text-[14px] text-muted">Noch kein Plan erkannt. Kopiere Claudes Antwort mit dem Block, der mit {PLAN_MARKER} beginnt.</p>
          )}
        </div>
      )}
    </BottomSheet>
  )
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="mt-4">
      <h3 className="mb-2 flex items-center gap-2 text-[15px] font-semibold">
        <span className="flex size-6 items-center justify-center rounded-full bg-accent text-[13px] text-accent-ink">{n}</span>
        {title}
      </h3>
      {children}
    </section>
  )
}
