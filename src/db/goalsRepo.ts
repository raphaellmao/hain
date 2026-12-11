/**
 * Schreibzugriffe für große Ziele sowie Wochen- und Monatsziele.
 */
import { db } from './schema'
import type { DateStr } from '../domain/dates'
import { GOAL_TEXT_MAX, GOAL_TITLE_MAX, TASK_TITLE_MAX, toMilestones, type ParsedMilestone } from '../domain/bigGoals'
import { PERIOD_TITLE_MAX } from '../domain/periodGoals'
import type { BigGoal, GoalTask, Milestone, PeriodGoal, PeriodScope, Todo } from '../domain/types'
import { TODO_MAX_LENGTH } from './repo'

const uid = () => crypto.randomUUID()
const text = (v: string | undefined, max: number) => {
  const t = (v ?? '').trim().slice(0, max)
  return t || undefined
}

// ── Große Ziele ─────────────────────────────────────────────────────────────

export interface BigGoalInput {
  title: string
  emoji: string
  why?: string
  deadline?: DateStr
  context?: string
  timePerWeek?: string
}

export async function saveBigGoal(input: BigGoalInput, id?: string): Promise<string> {
  const now = Date.now()
  const fields = {
    title: input.title.trim().slice(0, GOAL_TITLE_MAX),
    emoji: input.emoji || '🎯',
    why: text(input.why, GOAL_TEXT_MAX),
    deadline: input.deadline || undefined,
    context: text(input.context, GOAL_TEXT_MAX),
    timePerWeek: text(input.timePerWeek, 60),
    updatedAt: now,
  }
  if (id) {
    await db.bigGoals.update(id, fields)
    return id
  }
  const last = await db.bigGoals.orderBy('order').last()
  const goal: BigGoal = { id: uid(), ...fields, milestones: [], order: (last?.order ?? 0) + 1, deleted: false, createdAt: now }
  await db.bigGoals.add(goal)
  return goal.id
}

/** Weiches Löschen; offene To-dos aus seinen Aufträgen verschwinden mit */
export async function deleteBigGoal(id: string): Promise<void> {
  await db.transaction('rw', db.bigGoals, db.todos, async () => {
    const now = Date.now()
    await db.bigGoals.update(id, { deleted: true, updatedAt: now })
    await db.todos.filter((t) => t.goalRef?.goalId === id && !t.done && !t.deleted).modify({ deleted: true, updatedAt: now })
  })
}

export async function setGoalAchieved(id: string, on: DateStr | null): Promise<void> {
  await db.bigGoals.update(id, { achievedOn: on ?? undefined, updatedAt: Date.now() })
}

/** Einen eingelesenen Plan übernehmen (Fortschritt gleicher Aufträge bleibt) */
export async function applyPlan(id: string, parsed: ParsedMilestone[]): Promise<void> {
  await db.transaction('rw', db.bigGoals, db.todos, async () => {
    const goal = await db.bigGoals.get(id)
    if (!goal) return
    const milestones = toMilestones(parsed, goal.milestones, uid)
    // To-dos von Aufträgen, die es nicht mehr gibt und die noch offen sind, fallen weg
    const kept = new Set(milestones.flatMap((m) => m.tasks.map((t) => t.id)))
    const now = Date.now()
    await db.todos.filter((t) => t.goalRef?.goalId === id && !kept.has(t.goalRef.taskId) && !t.done && !t.deleted).modify({ deleted: true, updatedAt: now })
    await db.bigGoals.update(id, { milestones, updatedAt: now })
  })
}

async function editTasks(goalId: string, edit: (milestones: Milestone[]) => Milestone[]): Promise<void> {
  const goal = await db.bigGoals.get(goalId)
  if (!goal) return
  await db.bigGoals.update(goalId, { milestones: edit(goal.milestones), updatedAt: Date.now() })
}

const mapTask = (milestones: Milestone[], taskId: string, f: (t: GoalTask) => GoalTask) =>
  milestones.map((m) => ({ ...m, tasks: m.tasks.map((t) => (t.id === taskId ? f(t) : t)) }))

/** Auftrag abhaken – ein To-do dazu wird mit abgehakt */
export async function setGoalTaskDone(goalId: string, taskId: string, done: boolean): Promise<void> {
  await db.transaction('rw', db.bigGoals, db.todos, async () => {
    const goal = await db.bigGoals.get(goalId)
    const task = goal?.milestones.flatMap((m) => m.tasks).find((t) => t.id === taskId)
    if (!goal || !task) return
    const now = Date.now()
    await db.bigGoals.update(goalId, { milestones: mapTask(goal.milestones, taskId, (t) => ({ ...t, done, doneAt: done ? now : undefined })), updatedAt: now })
    if (task.todoId) {
      const todo = await db.todos.get(task.todoId)
      if (todo && !todo.deleted && !todo.repeat && todo.done !== done) await db.todos.update(todo.id, { done, doneAt: done ? now : undefined, updatedAt: now })
    }
  })
}

export async function addGoalTask(goalId: string, milestoneId: string, title: string): Promise<void> {
  const t = title.trim().slice(0, TASK_TITLE_MAX)
  if (!t) return
  await editTasks(goalId, (ms) => ms.map((m) => (m.id === milestoneId ? { ...m, tasks: [...m.tasks, { id: uid(), title: t, done: false }] } : m)))
}

export async function deleteGoalTask(goalId: string, taskId: string): Promise<void> {
  await db.transaction('rw', db.bigGoals, db.todos, async () => {
    const goal = await db.bigGoals.get(goalId)
    const task = goal?.milestones.flatMap((m) => m.tasks).find((t) => t.id === taskId)
    if (!goal || !task) return
    const now = Date.now()
    await db.bigGoals.update(goalId, { milestones: goal.milestones.map((m) => ({ ...m, tasks: m.tasks.filter((t) => t.id !== taskId) })).filter((m) => m.tasks.length > 0), updatedAt: now })
    if (task.todoId) {
      const todo = await db.todos.get(task.todoId)
      if (todo && !todo.done) await db.todos.update(todo.id, { deleted: true, updatedAt: now })
    }
  })
}

export async function addMilestone(goalId: string, title: string, firstTask: string, due?: DateStr): Promise<void> {
  const t = title.trim().slice(0, TASK_TITLE_MAX)
  const task = firstTask.trim().slice(0, TASK_TITLE_MAX)
  if (!t || !task) return
  await editTasks(goalId, (ms) => [...ms, { id: uid(), title: t, ...(due ? { due } : {}), tasks: [{ id: uid(), title: task, done: false }] }])
}

/**
 * Auftrag in die Woche legen: Es entsteht ein To-do „irgendwann diese Woche“.
 * Wer es dort abhakt, hakt den Auftrag mit ab (siehe setTodoDone).
 */
export async function planTaskThisWeek(goalId: string, taskId: string, monday: DateStr): Promise<string | null> {
  return db.transaction('rw', db.bigGoals, db.todos, async () => {
    const goal = await db.bigGoals.get(goalId)
    const task = goal?.milestones.flatMap((m) => m.tasks).find((t) => t.id === taskId)
    if (!goal || !task || task.done) return null
    if (task.todoId) {
      const existing = await db.todos.get(task.todoId)
      if (existing && !existing.deleted && !existing.done) return existing.id
    }
    const now = Date.now()
    const todo: Todo = {
      id: uid(),
      title: `${goal.emoji} ${task.title}`.slice(0, TODO_MAX_LENGTH),
      scope: 'woche',
      date: monday,
      reminders: [],
      goalRef: { goalId, taskId },
      done: false,
      deleted: false,
      createdAt: now,
      updatedAt: now,
    }
    await db.todos.add(todo)
    await db.bigGoals.update(goalId, { milestones: mapTask(goal.milestones, taskId, (t) => ({ ...t, todoId: todo.id })), updatedAt: now })
    return todo.id
  })
}

// ── Wochen- und Monatsziele ─────────────────────────────────────────────────

export interface PeriodGoalInput {
  title: string
  scope: PeriodScope
  period: DateStr
  target?: number
  unit?: string
  /** zählt Trainingstage von selbst (nur mit Zahl) */
  auto?: 'training' | 'habit'
  habitId?: string
}

export async function savePeriodGoal(input: PeriodGoalInput, id?: string): Promise<string> {
  const now = Date.now()
  const target = input.target && input.target > 0 ? Math.round(input.target * 100) / 100 : undefined
  const auto = target && (input.auto === 'training' || (input.auto === 'habit' && input.habitId)) ? input.auto : undefined
  const fields = {
    title: input.title.trim().slice(0, PERIOD_TITLE_MAX),
    target,
    unit: target ? text(input.unit, 20) : undefined,
    auto,
    habitId: auto === 'habit' ? input.habitId : undefined,
    // automatisch gezählt: nichts von Hand Gezähltes behalten (wird beim Lesen berechnet)
    ...(auto ? { amount: undefined } : {}),
    updatedAt: now,
  }
  if (id) {
    await db.periodGoals.update(id, fields)
    return id
  }
  const siblings = (await db.periodGoals.where('period').equals(input.period).toArray()).filter((g) => g.scope === input.scope)
  const goal: PeriodGoal = {
    id: uid(),
    ...fields,
    scope: input.scope,
    period: input.period,
    done: false,
    order: siblings.reduce((m, g) => Math.max(m, g.order), 0) + 1,
    deleted: false,
    createdAt: now,
  }
  await db.periodGoals.add(goal)
  return goal.id
}

export async function deletePeriodGoal(id: string): Promise<void> {
  await db.periodGoals.update(id, { deleted: true, updatedAt: Date.now() })
}

export async function setPeriodGoalDone(id: string, done: boolean): Promise<void> {
  const now = Date.now()
  await db.periodGoals.update(id, { done, doneAt: done ? now : undefined, updatedAt: now })
}

/** Zahl ändern (nie unter null) */
export async function setPeriodAmount(id: string, amount: number): Promise<void> {
  await db.periodGoals.update(id, { amount: Math.max(0, Math.round(amount * 100) / 100), updatedAt: Date.now() })
}

/** Nicht erreichte Ziele eines vergangenen Zeitraums in den aktuellen übernehmen (neu, bei null) */
export async function carryOver(goals: PeriodGoal[], scope: PeriodScope, period: DateStr): Promise<number> {
  for (const g of goals) await savePeriodGoal({ title: g.title, scope, period, target: g.target, unit: g.unit, auto: g.auto, habitId: g.habitId })
  return goals.length
}
