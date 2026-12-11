/**
 * Backup als JSON-Datei. Da alles nur auf dem Gerät liegt, ist das die
 * einzige Absicherung gegen Handyverlust oder einen gelöschten Browser-
 * speicher. Das Format ist versioniert, damit spätere Versionen alte
 * Backups noch lesen können.
 */
import { db } from './schema'
import { COLORS } from '../domain/colors'
import { isSpecies } from '../domain/species'
import { isExcuseReason } from '../domain/excuse'
import { parseRepeat } from '../domain/repeat'
import { parseGoal, roundAmount } from '../domain/goal'
import { absenceProblem } from '../domain/absence'
import { isMood } from '../domain/mood'
import { cleanPlan, ROUTINE_NAME_MAX } from '../domain/routine'
import { cleanReminders } from '../domain/todos'
import { cleanKg } from '../domain/bodyWeight'
import { type Absence, type BigGoal, type BodyWeight, type Checkin, type DayEntry, type Exercise, type Habit, type Milestone, type PeriodGoal, type Routine, type Settings, type Todo, type Workout, type WorkoutSet, DEFAULT_SETTINGS, isDensity } from '../domain/types'
import { GOAL_TEXT_MAX, GOAL_TITLE_MAX, MAX_MILESTONES, MAX_TASKS_PER_MILESTONE, TASK_TITLE_MAX } from '../domain/bigGoals'
import { PERIOD_TITLE_MAX, periodOf } from '../domain/periodGoals'
import { EXERCISE_NAME_MAX, EXERCISE_NOTE_MAX, MAX_REPS, MAX_WEIGHT, REST_MAX, REST_MIN } from '../domain/gym'
import { MAX_WORKOUT_EXERCISES, WORKOUT_NAME_MAX } from '../domain/workouts'
import { NOTE_MAX_LENGTH, TODO_MAX_LENGTH } from './repo'
import { startOfWeek, toDateStr } from '../domain/dates'

/** 1 = Habits + Abhakungen · 2 = zusätzlich Notizen pro Tag · 3 = zusätzlich To-dos · 4 = mehrere Erinnerungen je To-do · 5 = wiederkehrende To-dos · 6 = Tagesziele mit Menge oder Dauer · 7 = Abwesenheiten · 8 = Archiv · 9 = Stimmung · 10 = Plan je Gewohnheit und Routinen · 11 = große Ziele, Wochen-/Monatsziele, Training · 12 = Workouts · 13 = Körpergewicht */
export const BACKUP_VERSION = 13

export interface BackupFile {
  app: 'hain'
  version: number
  exportedAt: string
  settings: Settings
  habits: Habit[]
  checkins: Checkin[]
  dayEntries: DayEntry[]
  todos: Todo[]
  absences: Absence[]
  routines: Routine[]
  bigGoals: BigGoal[]
  periodGoals: PeriodGoal[]
  exercises: Exercise[]
  workoutSets: WorkoutSet[]
  workouts: Workout[]
  bodyWeights: BodyWeight[]
}

export async function createBackup(): Promise<BackupFile> {
  const habits = (await db.habits.toArray()).filter((h) => !h.deleted)
  const ids = new Set(habits.map((h) => h.id))
  const checkins = (await db.checkins.toArray()).filter((c) => (c.done || c.excused || (c.amount ?? 0) > 0) && ids.has(c.habitId))
  const dayEntries = (await db.dayEntries.toArray()).filter((e) => e.note !== '' || e.mood)
  const todos = (await db.todos.toArray()).filter((t) => !t.deleted)
  const absences = (await db.absences.toArray()).filter((a) => !a.deleted)
  const routines = (await db.routines.toArray()).filter((r) => !r.deleted)
  const bigGoals = (await db.bigGoals.toArray()).filter((g) => !g.deleted)
  const periodGoals = (await db.periodGoals.toArray()).filter((g) => !g.deleted)
  const exercises = (await db.exercises.toArray()).filter((e) => !e.deleted)
  const exerciseIds = new Set(exercises.map((e) => e.id))
  const workoutSets = (await db.workoutSets.toArray()).filter((x) => !x.deleted && exerciseIds.has(x.exerciseId))
  const workouts = (await db.workouts.toArray()).filter((w) => !w.deleted)
  const bodyWeights = (await db.bodyWeights.toArray()).filter((w) => !w.deleted)
  const settings = { ...DEFAULT_SETTINGS, ...((await db.meta.get('settings'))?.value as Partial<Settings>) }
  return {
    app: 'hain',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    settings,
    habits,
    checkins,
    dayEntries,
    todos,
    absences,
    routines,
    bigGoals,
    periodGoals,
    exercises,
    workoutSets,
    workouts,
    bodyWeights,
  }
}

/** Backup speichern: auf dem Handy über das Teilen-Menü („In Dateien sichern“), sonst als Download. */
export async function exportBackup(): Promise<void> {
  const backup = await createBackup()
  const name = `hain-backup-${toDateStr(new Date())}.json`
  const file = new File([JSON.stringify(backup, null, 1)], name, { type: 'application/json' })

  const touch = window.matchMedia('(pointer: coarse)').matches
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Hain-Backup' })
    } catch (e) {
      // Abbrechen im Teilen-Menü ist kein Fehler, zählt aber nicht als Backup
      if ((e as DOMException).name === 'AbortError') return
      throw e
    }
  } else {
    const url = URL.createObjectURL(file)
    const a = Object.assign(document.createElement('a'), { href: url, download: name })
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  await db.meta.put({ key: 'lastBackupAt', value: Date.now() })
}

// ── Einlesen & prüfen ───────────────────────────────────────────────────────

const DATE = /^\d{4}-\d{2}-\d{2}$/
const isDate = (v: unknown): v is string => typeof v === 'string' && DATE.test(v)
const isDays = (v: unknown): v is number[] =>
  Array.isArray(v) && v.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)

/** Kennungen: UUIDs und kurze Namen wie „demo-1“ – nie Zeilenumbrüche oder Riesentexte */
const ID = /^[A-Za-z0-9_.:-]{1,64}$/
const isId = (v: unknown): v is string => typeof v === 'string' && ID.test(v)

/** Obergrenzen gegen kaputte oder riesige Dateien (auch nach Jahren täglicher Nutzung weit entfernt) */
export const BACKUP_MAX_BYTES = 25 * 1024 * 1024
const MAX_ENTRIES = 1_000_000
const HABIT_NAME_MAX = 40

export class BackupError extends Error {}

/** Prüft eine Backup-Datei gründlich – kaputte Daten sollen nie in die Datenbank. */
export function parseBackup(text: string): BackupFile {
  if (text.length > BACKUP_MAX_BYTES) throw new BackupError('Die Datei ist zu groß für ein Hain-Backup.')
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new BackupError('Die Datei ist kein gültiges JSON.')
  }
  const b = raw as Partial<BackupFile>
  if (!b || b.app !== 'hain') throw new BackupError('Das ist kein Hain-Backup.')
  if (typeof b.version !== 'number' || b.version > BACKUP_VERSION) {
    throw new BackupError('Dieses Backup stammt aus einer neueren App-Version. Bitte zuerst die App aktualisieren.')
  }
  if (!Array.isArray(b.habits) || !Array.isArray(b.checkins)) throw new BackupError('Im Backup fehlen Daten.')
  const entries = Object.values(b as Record<string, unknown>).reduce<number>((n, v) => n + (Array.isArray(v) ? v.length : 0), 0)
  if (entries > MAX_ENTRIES) throw new BackupError('Das Backup enthält unplausibel viele Einträge.')

  const now = Date.now()
  const habitIds = new Set<string>()
  const habits: Habit[] = b.habits.map((h, i) => {
    const ok =
      h && isId(h.id) && typeof h.name === 'string' && h.name.trim() !== '' && typeof h.emoji === 'string' &&
      isDate(h.startDate) && typeof h.seed === 'number' && Number.isFinite(h.seed) && Array.isArray(h.schedule) &&
      h.schedule.length > 0 && h.schedule.length <= 400 && h.schedule.every((v) => v && isDate(v.from) && isDays(v.days))
    if (!ok) throw new BackupError(`Gewohnheit Nr. ${i + 1} im Backup ist beschädigt.`)
    if (habitIds.has(h.id)) throw new BackupError(`Gewohnheit Nr. ${i + 1} („${h.name.slice(0, 40)}“) kommt im Backup doppelt vor – die Datei ist beschädigt.`)
    habitIds.add(h.id)
    return {
      id: h.id,
      name: h.name.trim().slice(0, HABIT_NAME_MAX),
      emoji: [...h.emoji].slice(0, 8).join('') || '🌱',
      color: typeof h.color === 'string' && Object.hasOwn(COLORS, h.color) ? h.color : 'koralle',
      schedule: [...h.schedule].sort((a, c) => a.from.localeCompare(c.from)),
      startDate: h.startDate,
      seed: h.seed,
      ...(isSpecies(h.species) ? { species: h.species } : {}),
      ...(h.metaphor === 'schatten' || h.metaphor === 'pflanze' ? { metaphor: h.metaphor } : {}),
      ...(parseGoal(h.goal) ? { goal: parseGoal(h.goal) } : {}),
      ...(typeof h.plan === 'string' && cleanPlan(h.plan) ? { plan: cleanPlan(h.plan) } : {}),
      ...(h.archived && isDate(h.archived.since) && isDays(h.archived.days) ? { archived: { since: h.archived.since, days: h.archived.days } } : {}),
      order: typeof h.order === 'number' ? h.order : i + 1,
      deleted: false,
      createdAt: typeof h.createdAt === 'number' ? h.createdAt : now,
      updatedAt: typeof h.updatedAt === 'number' ? h.updatedAt : now,
    }
  })

  const ids = new Set(habits.map((h) => h.id))
  const checkins: Checkin[] = []
  for (const c of b.checkins) {
    if (!c || typeof c.habitId !== 'string' || !isDate(c.date) || !ids.has(c.habitId)) continue
    const amount = typeof c.amount === 'number' && Number.isFinite(c.amount) && c.amount >= 0 ? roundAmount(c.amount) : undefined
    // Ein Teilfortschritt ohne Haken ist nicht erledigt; alte Backups ohne done-Feld schon
    const done = c.done !== false && c.excused !== true && !(c.done === undefined && amount !== undefined)
    checkins.push({
      id: `${c.habitId}_${c.date}`,
      habitId: c.habitId,
      date: c.date,
      done,
      // Ausnahmetage („heute nicht möglich“) samt Grund
      ...(!done && c.excused === true
        ? {
            excused: true,
            reason: isExcuseReason(c.reason) ? c.reason : 'sonst',
            ...(typeof c.reasonNote === 'string' && c.reasonNote.trim() ? { reasonNote: c.reasonNote.slice(0, 140) } : {}),
          }
        : {}),
      ...(amount !== undefined ? { amount } : {}),
      updatedAt: typeof c.updatedAt === 'number' ? c.updatedAt : now,
    })
  }

  // Notizen gibt es erst ab Backup-Version 2 – ältere Backups haben keine
  const dayEntries: DayEntry[] = []
  const seen = new Set<string>()
  for (const e of Array.isArray(b.dayEntries) ? b.dayEntries : []) {
    if (!e || !isDate(e.date) || seen.has(e.date)) continue
    const note = typeof e.note === 'string' ? e.note.slice(0, NOTE_MAX_LENGTH) : ''
    const mood = isMood(e.mood) ? e.mood : undefined
    if (note.trim() === '' && !mood) continue
    seen.add(e.date)
    dayEntries.push({
      id: e.date,
      date: e.date,
      note: note.trim() === '' ? '' : note,
      ...(mood ? { mood } : {}),
      updatedAt: typeof e.updatedAt === 'number' ? e.updatedAt : now,
    })
  }

  // To-dos gibt es erst ab Backup-Version 3
  const todos: Todo[] = []
  const todoIds = new Set<string>()
  for (const t of Array.isArray(b.todos) ? b.todos : []) {
    if (!t || !isId(t.id) || todoIds.has(t.id) || typeof t.title !== 'string' || !t.title.trim() || !isDate(t.date)) continue
    if (t.scope !== 'tag' && t.scope !== 'woche') continue
    todoIds.add(t.id)
    const done = t.done === true
    // Bis Format 3 gab es genau eine Erinnerung; eine weggeklickte war erledigt
    const old = t as Todo & { remindAt?: unknown; remindedAt?: unknown }
    const reminders = Array.isArray(t.reminders) ? t.reminders : old.remindedAt ? [] : [old.remindAt]
    const repeat = parseRepeat(t.repeat)
    todos.push({
      id: t.id,
      title: t.title.slice(0, TODO_MAX_LENGTH),
      scope: t.scope,
      date: t.scope === 'woche' ? startOfWeek(t.date) : t.date,
      reminders: cleanReminders(reminders),
      ...(repeat ? { repeat } : {}),
      ...(isId(t.seriesId) ? { seriesId: t.seriesId } : {}),
      ...(t.goalRef && isId(t.goalRef.goalId) && isId(t.goalRef.taskId) ? { goalRef: { goalId: t.goalRef.goalId, taskId: t.goalRef.taskId } } : {}),
      done,
      ...(done && typeof t.doneAt === 'number' ? { doneAt: t.doneAt } : {}),
      deleted: false,
      createdAt: typeof t.createdAt === 'number' ? t.createdAt : now,
      updatedAt: typeof t.updatedAt === 'number' ? t.updatedAt : now,
    })
  }

  // Abwesenheiten gibt es erst ab Backup-Version 7
  const absences: Absence[] = []
  for (const a of Array.isArray(b.absences) ? b.absences : []) {
    if (!a || !isId(a.id) || !isDate(a.from) || !isDate(a.to) || absenceProblem(a.from, a.to)) continue
    // Nur Gewohnheiten, die es im Backup gibt; bleibt keine übrig, gilt sie für niemanden mehr
    const habitIds = Array.isArray(a.habitIds) ? a.habitIds.filter((id) => typeof id === 'string' && ids.has(id)) : undefined
    if (habitIds && habitIds.length === 0) continue
    absences.push({
      id: a.id,
      from: a.from,
      to: a.to,
      reason: isExcuseReason(a.reason) ? a.reason : 'sonst',
      ...(typeof a.note === 'string' && a.note.trim() ? { note: a.note.slice(0, 140) } : {}),
      ...(habitIds ? { habitIds } : {}),
      deleted: false,
      createdAt: typeof a.createdAt === 'number' ? a.createdAt : now,
      updatedAt: typeof a.updatedAt === 'number' ? a.updatedAt : now,
    })
  }

  // Routinen gibt es erst ab Backup-Version 10; jede Gewohnheit höchstens in einer
  const routines: Routine[] = []
  const taken = new Set<string>()
  for (const r of Array.isArray(b.routines) ? b.routines : []) {
    if (!r || !isId(r.id) || typeof r.name !== 'string' || !r.name.trim() || !Array.isArray(r.habitIds)) continue
    const habitIds = [...new Set(r.habitIds.filter((id) => typeof id === 'string' && ids.has(id) && !taken.has(id)))]
    if (habitIds.length === 0) continue
    habitIds.forEach((id) => taken.add(id))
    routines.push({
      id: r.id,
      name: r.name.trim().slice(0, ROUTINE_NAME_MAX),
      emoji: typeof r.emoji === 'string' && r.emoji ? r.emoji.slice(0, 8) : '🌅',
      ...(typeof r.cue === 'string' && cleanPlan(r.cue) ? { cue: cleanPlan(r.cue) } : {}),
      habitIds,
      order: typeof r.order === 'number' ? r.order : routines.length + 1,
      deleted: false,
      createdAt: typeof r.createdAt === 'number' ? r.createdAt : now,
      updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : now,
    })
  }

  // Ziele und Training gibt es erst ab Backup-Version 11
  const bigGoals = parseBigGoals(b.bigGoals, now)
  const periodGoals = parsePeriodGoals(b.periodGoals, ids, now)
  const exercises = parseExercises(b.exercises, now)
  const workouts = parseWorkouts(b.workouts, new Set(exercises.map((e) => e.id)), now)
  const workoutSets = parseWorkoutSets(b.workoutSets, new Set(exercises.map((e) => e.id)), new Set(workouts.map((w) => w.id)), now)

  const hour = b.settings?.dayStartHour
  const settings: Settings = {
    dayStartHour: Number.isInteger(hour) && hour! >= 0 && hour! <= 4 ? hour! : 0,
    density: isDensity(b.settings?.density) ? b.settings.density : 'normal',
    restTimer: b.settings?.restTimer !== false,
    restSound: b.settings?.restSound !== false,
    ...(typeof b.settings?.bodyTarget === 'number' && cleanKg(b.settings.bodyTarget) !== null ? { bodyTarget: cleanKg(b.settings.bodyTarget)! } : {}),
  }

  return {
    app: 'hain',
    version: b.version,
    exportedAt: String(b.exportedAt ?? ''),
    settings,
    habits,
    checkins,
    dayEntries,
    todos,
    absences,
    routines,
    bigGoals,
    periodGoals,
    exercises,
    workoutSets,
    workouts,
    bodyWeights: parseBodyWeights(b.bodyWeights, now),
  }
}

const str = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : [])

function parseBigGoals(raw: unknown, now: number): BigGoal[] {
  const out: BigGoal[] = []
  const seen = new Set<string>()
  for (const g of list(raw)) {
    const title = str(g.title, GOAL_TITLE_MAX)
    if (!isId(g.id) || seen.has(g.id) || !title) continue
    seen.add(g.id)
    const milestones: Milestone[] = list(g.milestones)
      .slice(0, MAX_MILESTONES)
      .map((m, i) => ({
        id: isId(m.id) ? m.id : `m${i}`,
        title: str(m.title, TASK_TITLE_MAX) ?? 'Etappe',
        ...(isDate(m.due) ? { due: m.due } : {}),
        tasks: list(m.tasks)
          .slice(0, MAX_TASKS_PER_MILESTONE)
          .filter((t) => isId(t.id) && str(t.title, TASK_TITLE_MAX))
          .map((t) => ({
            id: t.id as string,
            title: str(t.title, TASK_TITLE_MAX)!,
            done: t.done === true,
            ...(t.done === true && typeof t.doneAt === 'number' ? { doneAt: t.doneAt } : {}),
            ...(isId(t.todoId) ? { todoId: t.todoId } : {}),
          })),
      }))
      .filter((m) => m.tasks.length > 0)
    out.push({
      id: g.id,
      title,
      emoji: str(g.emoji, 8) ?? '🎯',
      ...(str(g.why, GOAL_TEXT_MAX) ? { why: str(g.why, GOAL_TEXT_MAX) } : {}),
      ...(isDate(g.deadline) ? { deadline: g.deadline } : {}),
      ...(str(g.context, GOAL_TEXT_MAX) ? { context: str(g.context, GOAL_TEXT_MAX) } : {}),
      ...(str(g.timePerWeek, 60) ? { timePerWeek: str(g.timePerWeek, 60) } : {}),
      milestones,
      ...(isDate(g.achievedOn) ? { achievedOn: g.achievedOn } : {}),
      order: num(g.order, out.length + 1),
      deleted: false,
      createdAt: num(g.createdAt, now),
      updatedAt: num(g.updatedAt, now),
    })
  }
  return out
}

function parsePeriodGoals(raw: unknown, habitIds: Set<string>, now: number): PeriodGoal[] {
  const out: PeriodGoal[] = []
  const seen = new Set<string>()
  for (const g of list(raw)) {
    const title = str(g.title, PERIOD_TITLE_MAX)
    if (!isId(g.id) || seen.has(g.id) || !title || !isDate(g.period)) continue
    if (g.scope !== 'woche' && g.scope !== 'monat' && g.scope !== 'jahr') continue
    seen.add(g.id)
    const target = typeof g.target === 'number' && Number.isFinite(g.target) && g.target > 0 ? g.target : undefined
    const amount = typeof g.amount === 'number' && Number.isFinite(g.amount) && g.amount >= 0 ? g.amount : undefined
    out.push({
      id: g.id,
      title,
      scope: g.scope,
      period: periodOf(g.scope, g.period),
      ...(target ? { target, ...(str(g.unit, 20) ? { unit: str(g.unit, 20) } : {}) } : {}),
      // automatisch gezählt: Stand wird aus den Sätzen berechnet, nicht übernommen
      ...(target && g.auto === 'training'
        ? { auto: 'training' as const }
        : target && g.auto === 'habit' && typeof g.habitId === 'string' && habitIds.has(g.habitId)
          ? { auto: 'habit' as const, habitId: g.habitId }
          : target && amount !== undefined
            ? { amount }
            : {}),
      done: !target && g.done === true,
      ...(!target && g.done === true && typeof g.doneAt === 'number' ? { doneAt: g.doneAt } : {}),
      order: num(g.order, out.length + 1),
      deleted: false,
      createdAt: num(g.createdAt, now),
      updatedAt: num(g.updatedAt, now),
    })
  }
  return out
}

function parseExercises(raw: unknown, now: number): Exercise[] {
  const out: Exercise[] = []
  const seen = new Set<string>()
  for (const e of list(raw)) {
    const name = str(e.name, EXERCISE_NAME_MAX)
    if (!isId(e.id) || seen.has(e.id) || !name) continue
    seen.add(e.id)
    out.push({
      id: e.id,
      name,
      ...(e.bodyweight === true ? { bodyweight: true } : {}),
      ...(str(e.note, EXERCISE_NOTE_MAX) ? { note: str(e.note, EXERCISE_NOTE_MAX) } : {}),
      ...(Number.isInteger(e.restSeconds) && (e.restSeconds as number) >= REST_MIN && (e.restSeconds as number) <= REST_MAX ? { restSeconds: e.restSeconds as number } : {}),
      order: num(e.order, out.length + 1),
      deleted: false,
      createdAt: num(e.createdAt, now),
      updatedAt: num(e.updatedAt, now),
    })
  }
  return out
}

function parseBodyWeights(raw: unknown, now: number): BodyWeight[] {
  const out: BodyWeight[] = []
  const seen = new Set<string>()
  for (const w of list(raw)) {
    const kg = typeof w.kg === 'number' ? cleanKg(w.kg) : null
    if (!isDate(w.date) || seen.has(w.date) || kg === null) continue
    seen.add(w.date)
    out.push({ id: w.date, date: w.date, kg, deleted: false, updatedAt: num(w.updatedAt, now) })
  }
  return out
}

function parseWorkouts(raw: unknown, exerciseIds: Set<string>, now: number): Workout[] {
  const out: Workout[] = []
  const seen = new Set<string>()
  for (const w of list(raw)) {
    const name = str(w.name, WORKOUT_NAME_MAX)
    if (!isId(w.id) || seen.has(w.id) || !name) continue
    seen.add(w.id)
    const ids = Array.isArray(w.exerciseIds) ? w.exerciseIds.filter((x): x is string => typeof x === 'string' && exerciseIds.has(x)) : []
    out.push({
      id: w.id,
      name,
      emoji: str(w.emoji, 16) || '💪',
      exerciseIds: [...new Set(ids)].slice(0, MAX_WORKOUT_EXERCISES),
      ...(isDays(w.days) && w.days.length ? { days: [...new Set(w.days)].sort() } : {}),
      order: num(w.order, out.length + 1),
      deleted: false,
      createdAt: num(w.createdAt, now),
      updatedAt: num(w.updatedAt, now),
    })
  }
  return out
}

function parseWorkoutSets(raw: unknown, exerciseIds: Set<string>, workoutIds: Set<string>, now: number): WorkoutSet[] {
  const out: WorkoutSet[] = []
  const seen = new Set<string>()
  for (const x of list(raw)) {
    if (!isId(x.id) || seen.has(x.id) || typeof x.exerciseId !== 'string' || !exerciseIds.has(x.exerciseId) || !isDate(x.date)) continue
    const weight = typeof x.weight === 'number' && Number.isFinite(x.weight) && x.weight >= 0 && x.weight <= MAX_WEIGHT ? x.weight : null
    const reps = typeof x.reps === 'number' && Number.isInteger(x.reps) && x.reps >= 1 && x.reps <= MAX_REPS ? x.reps : null
    if (weight === null || reps === null) continue
    seen.add(x.id)
    out.push({
      id: x.id,
      exerciseId: x.exerciseId,
      date: x.date,
      weight,
      reps,
      ...(typeof x.workoutId === 'string' && workoutIds.has(x.workoutId) ? { workoutId: x.workoutId } : {}),
      deleted: false,
      createdAt: num(x.createdAt, now),
      updatedAt: num(x.updatedAt, now),
    })
  }
  return out
}

/** Ersetzt ALLE vorhandenen Daten durch das Backup (in einer Transaktion: ganz oder gar nicht). */
export async function restoreBackup(backup: BackupFile): Promise<void> {
  const tables = [db.habits, db.checkins, db.dayEntries, db.todos, db.absences, db.routines, db.bigGoals, db.periodGoals, db.exercises, db.workoutSets, db.workouts, db.bodyWeights, db.meta]
  await db.transaction('rw', tables, async () => {
    await db.bigGoals.clear()
    await db.periodGoals.clear()
    await db.exercises.clear()
    await db.workoutSets.clear()
    await db.workouts.clear()
    await db.bodyWeights.clear()
    await db.bigGoals.bulkPut(backup.bigGoals)
    await db.periodGoals.bulkPut(backup.periodGoals)
    await db.exercises.bulkPut(backup.exercises)
    await db.workoutSets.bulkPut(backup.workoutSets)
    await db.workouts.bulkPut(backup.workouts)
    await db.bodyWeights.bulkPut(backup.bodyWeights)
    await db.routines.clear()
    await db.routines.bulkPut(backup.routines)
    await db.habits.clear()
    await db.checkins.clear()
    await db.dayEntries.clear()
    await db.todos.clear()
    await db.absences.clear()
    await db.habits.bulkAdd(backup.habits)
    await db.checkins.bulkPut(backup.checkins)
    await db.dayEntries.bulkPut(backup.dayEntries)
    await db.todos.bulkPut(backup.todos)
    await db.absences.bulkPut(backup.absences)
    await db.meta.put({ key: 'settings', value: backup.settings })
  })
}
