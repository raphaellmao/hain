import { useEffect, useState, type FormEvent } from 'react'
import { goBack, navigate, paths } from '../app/router'
import { useBigGoal, useTodos, useToday } from '../db/hooks'
import { addGoalTask, addMilestone, deleteBigGoal, deleteGoalTask, planTaskThisWeek, setGoalAchieved, setGoalTaskDone } from '../db/goalsRepo'
import { deadlineLabel, goalProgress, milestoneDone, nextTask, TASK_TITLE_MAX } from '../domain/bigGoals'
import { formatDayMonth, startOfWeek, type DateStr } from '../domain/dates'
import type { BigGoal, GoalTask, Milestone, Todo } from '../domain/types'
import { CheckCircle } from '../components/CheckCircle'
import { IconChevronLeft, IconPlus } from '../components/icons'
import { PlanSheet, type PlanMode } from '../components/PlanSheet'
import { SheetLayer } from '../components/SheetLayer'
import { BottomSheet } from '../components/BottomSheet'
import { confirmDialog } from '../lib/confirm'
import { celebrate, tick } from '../lib/haptics'
import { showToast } from '../lib/toast'
import { takePlanIntent } from '../lib/planIntent'

/** Ein großes Ziel mit seinem Plan */
export function BigGoalScreen({ id }: { id: string }) {
  const goal = useBigGoal(id)
  const todos = useTodos()
  const today = useToday()
  const [plan, setPlan] = useState<PlanMode | null>(null)
  const [taskSheet, setTaskSheet] = useState<GoalTask | null>(null)
  const [adding, setAdding] = useState(false)

  // Direkt nach dem Anlegen: gleich mit Claude planen
  useEffect(() => {
    if (takePlanIntent(id)) setPlan('claude')
  }, [id])

  if (goal === undefined || !todos) return null
  if (goal === null)
    return (
      <div className="px-safe pt-safe py-10 text-center text-muted">
        Dieses Ziel gibt es nicht mehr.
        <button type="button" onClick={() => navigate(paths.ziele, { replace: true })} className="mt-4 block h-11 w-full text-accent">
          Zu den Zielen
        </button>
      </div>
    )

  const p = goalProgress(goal)
  const next = nextTask(goal)
  const openTodo = (t: GoalTask) => (t.todoId ? todos.find((x) => x.id === t.todoId && !x.deleted && !x.done) : undefined)

  async function achieve() {
    if (!goal) return
    await setGoalAchieved(goal.id, today)
    celebrate()
    showToast('Großes Ziel erreicht! Stark.', '🏔️', 4000)
  }

  async function remove() {
    if (!goal) return
    if (await confirmDialog({ title: 'Ziel löschen?', message: `„${goal.title}“ samt Plan. Erledigte To-dos bleiben.`, confirm: 'Löschen', danger: true })) {
      await deleteBigGoal(goal.id)
      goBack(paths.ziele)
    }
  }

  return (
    <div className="pb-nav">
      <header className="px-safe pt-safe">
        <div className="flex items-center justify-between">
          <button type="button" onClick={() => goBack(paths.ziele)} className="-ml-2 flex h-11 items-center gap-0.5 pr-3 text-[17px] font-medium text-accent">
            <IconChevronLeft width={22} height={22} />
            Ziele
          </button>
          <button type="button" onClick={() => navigate(paths.zielForm(goal.id))} className="-mr-1 h-11 px-2 text-[17px] text-accent">
            Bearbeiten
          </button>
        </div>
        <div className="mt-1 flex items-start gap-3">
          <span className="text-[40px] leading-none" aria-hidden>
            {goal.emoji}
          </span>
          <div className="min-w-0">
            <h1 className="text-[26px] font-bold leading-tight break-words">{goal.title}</h1>
            <p className="mt-0.5 text-[14px] text-muted">
              {[
                goal.deadline ? `bis ${formatDayMonth(goal.deadline)} ${goal.deadline.slice(0, 4)} · ${deadlineLabel(goal.deadline, today)}` : 'ohne Frist',
                goal.timePerWeek ? `${goal.timePerWeek} pro Woche` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </div>
        {goal.why && <p className="mt-3 rounded-2xl bg-surface px-4 py-3 text-[15px] leading-snug italic">„{goal.why}“</p>}
      </header>

      <main className="px-safe mt-4 flex flex-col gap-4">
        {goal.achievedOn && (
          <div className="rounded-3xl bg-accent/12 p-4 text-center">
            <p className="text-[34px]" aria-hidden>
              🏔️
            </p>
            <p className="text-[17px] font-semibold">Erreicht am {formatDayMonth(goal.achievedOn)} {goal.achievedOn.slice(0, 4)}</p>
            <button type="button" onClick={() => void setGoalAchieved(goal.id, null)} className="mt-1 h-10 text-[15px] font-medium text-accent">
              Doch noch nicht erreicht
            </button>
          </div>
        )}

        {p.total > 0 ? (
          <>
            <div className="rounded-3xl bg-surface p-4">
              <div className="flex items-baseline justify-between">
                <span className="text-[15px] font-semibold">Fortschritt</span>
                <span className="text-[15px] font-semibold tabular-nums">{Math.round(p.share * 100)} %</span>
              </div>
              <div className="mt-2 h-3 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={Math.round(p.share * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Fortschritt">
                <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${p.share * 100}%` }} />
              </div>
              <p className="mt-2 text-[14px] text-muted">
                {p.done} von {p.total} Aufträgen erledigt
                {next ? (
                  <>
                    {' · als Nächstes: '}
                    <span className="text-ink">{next.task.title}</span>
                  </>
                ) : (
                  ''
                )}
              </p>
              {!next && !goal.achievedOn && (
                <button type="button" onClick={() => void achieve()} className="mt-3 h-12 w-full rounded-2xl bg-accent text-[16px] font-semibold text-accent-ink">
                  🏔️ Ziel erreicht!
                </button>
              )}
            </div>

            {goal.milestones.map((m, i) => (
              <MilestoneCard
                key={m.id}
                goal={goal}
                milestone={m}
                index={i}
                today={today}
                openTodo={openTodo}
                onTask={(t) => setTaskSheet(t)}
              />
            ))}

            {adding ? (
              <NewMilestone goal={goal} onDone={() => setAdding(false)} />
            ) : (
              <button type="button" onClick={() => setAdding(true)} className="h-12 rounded-2xl border border-dashed border-line text-[15px] font-medium text-muted">
                + Etappe hinzufügen
              </button>
            )}

            <div className="flex flex-col gap-2">
              <button type="button" onClick={() => setPlan('ueberarbeiten')} className="h-12 rounded-2xl bg-surface text-[16px] font-semibold">
                ✨ Plan mit Claude überarbeiten
              </button>
              <button type="button" onClick={() => setPlan('text')} className="h-12 rounded-2xl bg-surface text-[16px] font-medium">
                Plan als Text bearbeiten
              </button>
            </div>
          </>
        ) : (
          <div className="rounded-3xl bg-surface p-4">
            <p className="text-[28px]" aria-hidden>
              🗺️
            </p>
            <h2 className="mt-1 text-[18px] font-semibold">Den Weg planen</h2>
            <p className="mt-1 text-[15px] leading-snug text-muted">
              Claude stellt dir ein paar Fragen und zerlegt das Ziel in Etappen mit kleinen Aufträgen. Die Antwort fügst du hier ein – fertig ist der Plan. Läuft über die
              Claude-App, ganz ohne Zusatzkosten.
            </p>
            <button type="button" onClick={() => setPlan('claude')} className="mt-3 h-13 w-full rounded-2xl bg-accent text-[17px] font-semibold text-accent-ink">
              ✨ Mit Claude planen
            </button>
            <button type="button" onClick={() => setPlan('text')} className="mt-2 h-12 w-full rounded-2xl bg-surface-2 text-[16px] font-medium">
              Selbst planen
            </button>
          </div>
        )}

        <button type="button" onClick={() => void remove()} className="mt-2 h-12 rounded-2xl text-[16px] font-medium text-danger">
          Ziel löschen
        </button>
      </main>

      <SheetLayer>
        {plan && <PlanSheet key="plan" goal={goal} mode={plan} today={today} onClose={() => setPlan(null)} />}
        {taskSheet && <TaskSheet key="task" goal={goal} task={taskSheet} todo={openTodo(taskSheet)} today={today} onClose={() => setTaskSheet(null)} />}
      </SheetLayer>
    </div>
  )
}

function MilestoneCard({ goal, milestone: m, index, today, openTodo, onTask }: {
  goal: BigGoal
  milestone: Milestone
  index: number
  today: DateStr
  openTodo: (t: GoalTask) => Todo | undefined
  onTask: (t: GoalTask) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const done = m.tasks.filter((t) => t.done).length
  const complete = milestoneDone(m)

  async function toggle(t: GoalTask) {
    tick()
    await setGoalTaskDone(goal.id, t.id, !t.done)
    if (!t.done && m.tasks.every((x) => x.id === t.id || x.done)) {
      celebrate()
      showToast(`Etappe geschafft: ${m.title}`, '🚩', 3500)
    }
  }

  async function add(e: FormEvent) {
    e.preventDefault()
    if (draft?.trim()) await addGoalTask(goal.id, m.id, draft)
    setDraft(null)
  }

  return (
    <section className="rounded-3xl bg-surface p-4" aria-label={`Etappe ${index + 1}: ${m.title}`} data-milestone={m.title}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold tracking-wide text-muted uppercase">
            Etappe {index + 1}
            {m.due && ` · bis ${formatDayMonth(m.due)}`}
            {m.due && !complete && m.due < today && <span className="text-warn"> · überfällig</span>}
          </p>
          <h2 className={`text-[17px] font-semibold leading-snug ${complete ? 'text-muted' : ''}`}>
            {complete && '🚩 '}
            {m.title}
          </h2>
        </div>
        <span className="shrink-0 pt-4 text-[14px] font-semibold text-muted tabular-nums">
          {done}/{m.tasks.length}
        </span>
      </div>
      <ul className="mt-2 flex flex-col">
        {m.tasks.map((t) => {
          const todo = openTodo(t)
          return (
            <li key={t.id} className="flex items-center" data-task={t.title}>
              <button type="button" onClick={() => void toggle(t)} role="checkbox" aria-checked={t.done} aria-label={`${t.title} erledigt`} className="-ml-2 flex size-11 shrink-0 items-center justify-center">
                <CheckCircle done={t.done} color="var(--accent)" size={24} />
              </button>
              <button type="button" onClick={() => onTask(t)} className="min-h-11 min-w-0 flex-1 py-2 text-left">
                <span className={`block text-[15px] leading-snug break-words ${t.done ? 'text-muted line-through' : ''}`}>{t.title}</span>
                {todo && !t.done && <span className="block text-[12px] font-medium text-accent">📅 in den To-dos dieser Woche</span>}
              </button>
            </li>
          )
        })}
      </ul>
      {draft === null ? (
        <button type="button" onClick={() => setDraft('')} className="mt-1 flex h-10 items-center gap-1.5 text-[14px] font-medium text-accent">
          <IconPlus width={18} height={18} />
          Auftrag
        </button>
      ) : (
        <form onSubmit={(e) => void add(e)} className="mt-2 flex gap-2">
          <input
            autoFocus
            value={draft}
            maxLength={TASK_TITLE_MAX}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => !draft.trim() && setDraft(null)}
            placeholder="Neuer Auftrag"
            aria-label="Neuer Auftrag"
            className="h-11 min-w-0 flex-1 rounded-xl bg-surface-2 px-3 text-[15px] outline-none focus:ring-2 focus:ring-accent"
          />
          <button type="submit" className="h-11 rounded-xl bg-accent px-4 text-[15px] font-semibold text-accent-ink">
            OK
          </button>
        </form>
      )}
    </section>
  )
}

function NewMilestone({ goal, onDone }: { goal: BigGoal; onDone: () => void }) {
  const [title, setTitle] = useState('')
  const [task, setTask] = useState('')
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void addMilestone(goal.id, title, task).then(onDone)
      }}
      className="flex flex-col gap-2 rounded-3xl bg-surface p-4"
    >
      <input autoFocus value={title} maxLength={TASK_TITLE_MAX} onChange={(e) => setTitle(e.target.value)} placeholder="Name der Etappe" aria-label="Name der Etappe" className="h-11 rounded-xl bg-surface-2 px-3 text-[15px] outline-none focus:ring-2 focus:ring-accent" />
      <input value={task} maxLength={TASK_TITLE_MAX} onChange={(e) => setTask(e.target.value)} placeholder="Erster Auftrag" aria-label="Erster Auftrag" className="h-11 rounded-xl bg-surface-2 px-3 text-[15px] outline-none focus:ring-2 focus:ring-accent" />
      <div className="flex gap-2">
        <button type="button" onClick={onDone} className="h-11 flex-1 rounded-xl bg-surface-2 text-[15px] font-medium">
          Abbrechen
        </button>
        <button type="submit" disabled={!title.trim() || !task.trim()} className="h-11 flex-1 rounded-xl bg-accent text-[15px] font-semibold text-accent-ink disabled:opacity-40">
          Hinzufügen
        </button>
      </div>
    </form>
  )
}

/** Was mit einem Auftrag geht: in die Woche legen, löschen */
function TaskSheet({ goal, task, todo, today, onClose }: { goal: BigGoal; task: GoalTask; todo?: Todo; today: DateStr; onClose: () => void }) {
  async function plan() {
    await planTaskThisWeek(goal.id, task.id, startOfWeek(today))
    showToast('In den To-dos dieser Woche', '📅')
    onClose()
  }
  async function remove() {
    await deleteGoalTask(goal.id, task.id)
    onClose()
  }
  return (
    <BottomSheet labelledBy="task-title" onClose={onClose}>
      <h2 id="task-title" className="text-[20px] font-bold leading-snug">
        {task.title}
      </h2>
      <p className="mt-1 text-[14px] text-muted">
        {task.done ? 'Erledigt.' : todo ? 'Liegt in den To-dos dieser Woche – dort abhaken zählt auch hier.' : 'Leg ihn in deine Woche, dann erscheint er bei den To-dos.'}
      </p>
      <div className="mt-4 flex flex-col gap-2">
        {!task.done && !todo && (
          <button type="button" onClick={() => void plan()} className="h-13 rounded-2xl bg-accent text-[17px] font-semibold text-accent-ink">
            📅 Diese Woche erledigen
          </button>
        )}
        <button type="button" onClick={() => void setGoalTaskDone(goal.id, task.id, !task.done).then(onClose)} className="h-12 rounded-2xl bg-surface-2 text-[16px] font-medium">
          {task.done ? 'Doch noch offen' : 'Als erledigt abhaken'}
        </button>
        <button type="button" onClick={() => void remove()} className="h-12 rounded-2xl text-[16px] font-medium text-danger">
          Auftrag löschen
        </button>
      </div>
    </BottomSheet>
  )
}
