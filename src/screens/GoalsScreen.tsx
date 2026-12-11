import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { navigate, paths } from '../app/router'
import { useBigGoals, usePeriodGoals, useToday } from '../db/hooks'
import { carryOver, setPeriodAmount, setPeriodGoalDone } from '../db/goalsRepo'
import { deadlineLabel, goalProgress, nextTask } from '../domain/bigGoals'
import { amountLabel, canPlanAhead, daysLeftIn, goalsIn, isReached, isoWeek, PERIOD_SCOPES, periodLabel, periodName, periodOf, SCOPE_TEXT, shiftPeriod, tally } from '../domain/periodGoals'
import { formatMonthYear, type DateStr } from '../domain/dates'
import type { BigGoal, PeriodGoal, PeriodScope } from '../domain/types'
import { CheckCircle } from '../components/CheckCircle'
import { IconChevronRight, IconPlus } from '../components/icons'
import { PeriodGoalSheet, type PeriodSheetState } from '../components/PeriodGoalSheet'
import { SheetLayer } from '../components/SheetLayer'
import { celebrate, tick } from '../lib/haptics'
import { showToast } from '../lib/toast'

/** Ziele: diese Woche, dieser Monat, dieses Jahr und die großen, langfristigen */
export function GoalsScreen() {
  const today = useToday()
  const periodGoals = usePeriodGoals()
  const bigGoals = useBigGoals()
  const [sheet, setSheet] = useState<PeriodSheetState | null>(null)
  const [showAchieved, setShowAchieved] = useState(false)

  if (!periodGoals || !bigGoals) return null
  const active = bigGoals.filter((g) => !g.achievedOn)
  const achieved = bigGoals.filter((g) => g.achievedOn).sort((a, b) => b.achievedOn!.localeCompare(a.achievedOn!))

  return (
    <div className="pb-nav">
      <header className="px-safe pt-safe">
        <div className="pt-2 pb-3">
          <p className="text-[13px] font-semibold tracking-wide text-muted uppercase">
            KW {isoWeek(today)} · {formatMonthYear(periodOf('monat', today))}
          </p>
          <h1 className="text-[32px] font-bold leading-tight">Ziele</h1>
        </div>
      </header>

      <main className="px-safe flex flex-col gap-6">
        {PERIOD_SCOPES.map((scope) => (
          <PeriodSection key={scope} scope={scope} today={today} goals={periodGoals} onEdit={(goal) => setSheet({ scope, goal })} onAdd={() => setSheet({ scope })} onPlan={(period) => setSheet({ scope, period })} />
        ))}

        <section aria-labelledby="langfristig">
          <SectionHead id="langfristig" title="Langfristig" onAdd={() => navigate(paths.zielForm())} addLabel="Großes Ziel anlegen" />
          {active.length === 0 ? (
            <button type="button" onClick={() => navigate(paths.zielForm())} className="w-full rounded-3xl bg-surface p-4 text-left">
              <span className="text-[28px]" aria-hidden>
                🏔️
              </span>
              <span className="mt-1 block text-[17px] font-semibold">Ein großes Ziel anlegen</span>
              <span className="mt-1 block text-[14px] leading-snug text-muted">
                Halbmarathon, Beförderung, Sprache lernen … Mit Claude zerlegst du es in Etappen und kleine Aufträge, die du Woche für Woche abhakst.
              </span>
              <span className="mt-3 inline-flex h-10 items-center rounded-full bg-accent px-4 text-[15px] font-semibold text-accent-ink">Los geht’s</span>
            </button>
          ) : (
            <ul className="flex flex-col gap-2">
              {active.map((g) => (
                <BigGoalCard key={g.id} goal={g} today={today} />
              ))}
            </ul>
          )}
        </section>

        {achieved.length > 0 && (
          <section>
            <button
              type="button"
              onClick={() => setShowAchieved((v) => !v)}
              aria-expanded={showAchieved}
              className="flex min-h-11 w-full items-center justify-between px-1 text-[13px] font-semibold tracking-wide text-muted uppercase"
            >
              Erreicht ({achieved.length})
              <span className={`transition-transform ${showAchieved ? 'rotate-90' : ''}`} aria-hidden>
                ›
              </span>
            </button>
            {showAchieved && (
              <ul className="flex flex-col gap-2">
                {achieved.map((g) => (
                  <BigGoalCard key={g.id} goal={g} today={today} />
                ))}
              </ul>
            )}
          </section>
        )}
      </main>

      <SheetLayer>{sheet && <PeriodGoalSheet key="period" state={sheet} today={today} onClose={() => setSheet(null)} />}</SheetLayer>
    </div>
  )
}

function SectionHead({ id, title, note, onAdd, addLabel }: { id: string; title: string; note?: string; onAdd?: () => void; addLabel?: string }) {
  return (
    <div className="mb-1 flex min-h-9 items-center justify-between gap-2 px-1">
      <h2 id={id} className="text-[13px] font-semibold tracking-wide text-muted uppercase">
        {title}
        {note && <span className="font-medium normal-case"> · {note}</span>}
      </h2>
      {onAdd && (
        <button type="button" onClick={onAdd} aria-label={addLabel} className="-mr-1 flex size-9 items-center justify-center rounded-xl text-accent">
          <IconPlus width={20} height={20} />
        </button>
      )}
    </div>
  )
}

function PeriodSection({ scope, today, goals, onEdit, onAdd, onPlan }: {
  scope: PeriodScope
  today: DateStr
  goals: PeriodGoal[]
  onEdit: (g: PeriodGoal) => void
  onAdd: () => void
  /** Ziel für den nächsten Zeitraum anlegen */
  onPlan: (period: DateStr) => void
}) {
  const period = periodOf(scope, today)
  const list = useMemo(() => goalsIn(goals, scope, period), [goals, scope, period])
  const nextPeriod = shiftPeriod(scope, period, 1)
  const upcoming = useMemo(() => goalsIn(goals, scope, nextPeriod), [goals, scope, nextPeriod])
  const prevPeriod = shiftPeriod(scope, period, -1)
  const prev = useMemo(() => goalsIn(goals, scope, prevPeriod), [goals, scope, prevPeriod])
  const t = tally(list)
  const left = daysLeftIn(scope, period, today)
  const text = SCOPE_TEXT[scope]
  const label = scope === 'woche' ? `KW ${isoWeek(period)}` : scope === 'monat' ? periodLabel('monat', period).split(' ')[0] : periodLabel('jahr', period)
  const note = `${label} · ${left === 1 ? 'letzter Tag' : `noch ${left} Tage`}`

  // Unerreichtes vom letzten Mal, das nicht schon übernommen wurde
  const titles = new Set(list.map((g) => g.title.toLocaleLowerCase('de')))
  const open = prev.filter((g) => !isReached(g) && !titles.has(g.title.toLocaleLowerCase('de')))
  const pt = tally(prev)

  return (
    <section aria-labelledby={`ziele-${scope}`}>
      <SectionHead id={`ziele-${scope}`} title={text.title} note={note} onAdd={onAdd} addLabel={text.add} />
      {list.length > 0 ? (
        <>
          <ul className="flex flex-col gap-2">
            {list.map((g) => (
              <PeriodGoalRow key={g.id} goal={g} scope={scope} onEdit={() => onEdit(g)} />
            ))}
          </ul>
          {list.length > 1 && (
            <p className="mt-1.5 px-1 text-[13px] text-muted">
              {t.reached === t.total ? `Alle ${t.total} erreicht 🎉` : `${t.reached} von ${t.total} erreicht`}
            </p>
          )}
        </>
      ) : (
        <button type="button" onClick={onAdd} className="w-full rounded-2xl border border-dashed border-line px-4 py-3 text-left text-[14px] text-muted">
          {text.empty}
        </button>
      )}
      {prev.length > 0 && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-2xl bg-surface/60 px-3 py-2 text-[13px] text-muted">
          <span>
            {text.previous}: {pt.reached} von {pt.total} erreicht
          </span>
          {open.length > 0 && (
            <button
              type="button"
              onClick={() =>
                void carryOver(open, scope, period).then((n) => showToast(n === 1 ? '1 Ziel übernommen' : `${n} Ziele übernommen`, '↪️'))
              }
              className="h-9 shrink-0 rounded-xl px-2 font-semibold text-accent"
            >
              {open.length === 1 ? 'Offenes übernehmen' : `${open.length} offene übernehmen`}
            </button>
          )}
        </div>
      )}
      {(canPlanAhead(scope, today) || upcoming.length > 0) && (
        <div className="mt-2 rounded-2xl border border-dashed border-line px-3 pt-1 pb-2" data-plan-ahead={scope}>
          <div className="flex min-h-10 items-center justify-between gap-2">
            <p className="text-[14px] font-semibold">
              {text.next} · <span className="font-medium text-muted">{periodName(scope, nextPeriod)}</span>
            </p>
            <button type="button" onClick={() => onPlan(nextPeriod)} aria-label={`Ziel für ${periodName(scope, nextPeriod)} planen`} className="h-9 shrink-0 rounded-xl px-2 text-[14px] font-semibold text-accent">
              + Planen
            </button>
          </div>
          {upcoming.length > 0 ? (
            <ul className="flex flex-col">
              {upcoming.map((g) => (
                <li key={g.id}>
                  <button type="button" onClick={() => onEdit(g)} className="flex min-h-9 w-full items-center justify-between gap-2 text-left text-[15px]" data-upcoming-goal={g.title}>
                    <span className="truncate">{g.title}</span>
                    {g.target !== undefined && (
                      <span className="shrink-0 text-[13px] text-muted tabular-nums">
                        {new Intl.NumberFormat('de-DE').format(g.target)} {g.unit}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="pb-1 text-[13px] leading-snug text-muted">{text.planHint}</p>
          )}
        </div>
      )}
    </section>
  )
}

function PeriodGoalRow({ goal, scope, onEdit }: { goal: PeriodGoal; scope: PeriodScope; onEdit: () => void }) {
  const reached = isReached(goal)
  const counted = goal.target !== undefined
  const share = counted ? Math.min(1, (goal.amount ?? 0) / goal.target!) : reached ? 1 : 0

  function cheer() {
    celebrate()
    showToast(`${SCOPE_TEXT[scope].goal} erreicht!`, scope === 'jahr' ? '🏆' : '🎯')
  }

  function toggle() {
    tick()
    if (!reached) cheer()
    void setPeriodGoalDone(goal.id, !goal.done)
  }

  function change(delta: number) {
    tick()
    const next = (goal.amount ?? 0) + delta
    if (!reached && next >= goal.target! - 1e-9) cheer()
    void setPeriodAmount(goal.id, next)
  }

  return (
    <motion.li layout="position" className="relative flex items-center overflow-hidden rounded-2xl bg-surface" data-period-goal={goal.title}>
      {counted && <span className="absolute inset-y-0 left-0 bg-accent/12 transition-[width] duration-300" style={{ width: `${share * 100}%` }} aria-hidden />}
      {counted ? (
        <span className="relative flex size-14 shrink-0 items-center justify-center text-[22px]" aria-hidden>
          {reached ? '🎯' : '◎'}
        </span>
      ) : (
        <button type="button" onClick={toggle} role="checkbox" aria-checked={reached} aria-label={`${goal.title} erreicht`} className="relative flex size-14 shrink-0 items-center justify-center">
          <CheckCircle done={reached} color="var(--accent)" size={28} />
        </button>
      )}
      <button type="button" onClick={onEdit} className="relative min-h-14 min-w-0 flex-1 py-2.5 pr-2 text-left">
        <span className={`block text-[16px] leading-snug break-words ${reached && !counted ? 'text-muted line-through' : ''}`}>{goal.title}</span>
        {counted && (
          <span className={`mt-0.5 block text-[13px] tabular-nums ${reached ? 'font-semibold text-accent' : 'text-muted'}`}>
            {amountLabel(goal)}
            {goal.auto && <span className="font-normal text-muted"> · automatisch</span>}
          </span>
        )}
      </button>
      {counted && goal.auto && (
        <button
          type="button"
          onClick={() => navigate(goal.auto === 'habit' ? paths.today : paths.training, { replace: true })}
          aria-label={goal.auto === 'habit' ? `${goal.title}: zu Heute` : `${goal.title}: zum Training`}
          className="relative mr-2 flex h-11 shrink-0 items-center gap-1 rounded-full bg-surface-2 px-3 text-[14px] font-medium"
          data-auto-goal={goal.auto}
        >
          {goal.auto === 'habit' ? '🌱 Heute' : '🏋️ Training'}
        </button>
      )}
      {counted && !goal.auto && (
        <div className="relative flex shrink-0 items-center pr-2">
          <button
            type="button"
            onClick={() => change(-1)}
            disabled={(goal.amount ?? 0) <= 0}
            aria-label={`${goal.title}: eins weniger`}
            className="flex size-10 items-center justify-center rounded-full text-[22px] text-muted disabled:opacity-30"
          >
            −
          </button>
          <button
            type="button"
            onClick={() => change(1)}
            aria-label={`${goal.title}: eins mehr`}
            className="flex size-11 items-center justify-center rounded-full bg-accent text-accent-ink"
          >
            <IconPlus width={22} height={22} />
          </button>
        </div>
      )}
    </motion.li>
  )
}

export function BigGoalCard({ goal, today }: { goal: BigGoal; today: DateStr }) {
  const p = goalProgress(goal)
  const next = nextTask(goal)
  const meta = [goal.achievedOn ? '🏔️ erreicht' : goal.deadline ? deadlineLabel(goal.deadline, today) : null, p.total ? `${p.done} / ${p.total} Aufträge` : null].filter(Boolean)
  return (
    <li>
      <button type="button" onClick={() => navigate(paths.ziel(goal.id))} className="flex w-full items-start gap-3 rounded-3xl bg-surface p-4 text-left" data-big-goal={goal.title}>
        <span className="text-[30px] leading-none" aria-hidden>
          {goal.emoji}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-semibold leading-snug">{goal.title}</span>
          {meta.length > 0 && <span className="mt-0.5 block text-[13px] text-muted">{meta.join(' · ')}</span>}
          {p.total > 0 && (
            <span className="mt-2 block h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
              <span className="block h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${p.share * 100}%` }} />
            </span>
          )}
          {!goal.achievedOn &&
            (p.total === 0 ? (
              <span className="mt-2 block text-[14px] font-medium text-accent">Noch kein Plan – mit Claude planen</span>
            ) : next ? (
              <span className="mt-2 block text-[14px] leading-snug">
                <span className="text-muted">Als Nächstes: </span>
                {next.task.title}
              </span>
            ) : (
              <span className="mt-2 block text-[14px] font-medium text-accent">Alle Aufträge erledigt – Ziel erreicht?</span>
            ))}
        </span>
        <IconChevronRight width={20} height={20} className="mt-1 shrink-0 text-muted" />
      </button>
    </li>
  )
}
