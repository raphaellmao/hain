import type { DateStr } from './dates'
import type { ColorKey } from './colors'
import type { SpeciesKey } from './species'
import type { ExcuseReason } from './excuse'

/**
 * Ab `from` gilt: fällig an den Wochentagen `days` (0 = So … 6 = Sa).
 * Ein Habit hat eine Liste davon – ändert man die Häufigkeit, kommt ein
 * neuer Eintrag ab dem Änderungstag dazu. So bleibt die Vergangenheit
 * (Streaks, Statistik, Baum) korrekt.
 */
export interface ScheduleVersion {
  from: DateStr
  days: number[]
}

export interface Habit {
  /** UUID – sync-tauglich, anders als fortlaufende Nummern */
  id: string
  name: string
  emoji: string
  color: ColorKey
  /** aufsteigend nach `from` sortiert, mindestens ein Eintrag */
  schedule: ScheduleVersion[]
  /** ab diesem Tag zählt das Habit (fällig / verpasst) */
  startDate: DateStr
  /** bestimmt die Form des Baums – gleicher Seed, gleicher Baum */
  seed: number
  /** Pflanzenart; fehlt bei Habits von vor der Einführung → Laubbaum */
  species?: SpeciesKey
  /** Bild für den Fortschritt: wachsende Pflanze (Standard) oder Schatten-Ich */
  metaphor?: Metaphor
  /** Tagesziel (Menge oder Dauer) statt einfachem Abhaken; fehlt = abhaken */
  goal?: HabitGoal
  /** Plan: wann und wo bzw. wonach („Nach dem Dienst“, „Um 6:30 Uhr im Flur“) – routine.ts */
  plan?: string
  /**
   * Im Archiv: verschwindet aus „Heute“ und dem Garten. Ab `since` ist sie an keinem
   * Tag fällig (eigene Version in `schedule`), `days` sind die Tage für das Zurückholen.
   */
  archived?: { since: DateStr; days: number[] }
  /** Sortierung in Listen */
  order: number
  /** Gelöschte Habits bleiben als „Grabstein“ liegen (für späteren Sync) */
  deleted: boolean
  createdAt: number
  updatedAt: number
}

export type Metaphor = 'pflanze' | 'schatten'

export type GoalKind = 'menge' | 'dauer'

/** Tagesziel einer Gewohnheit (Logik: goal.ts). Erreicht heißt erledigt. */
export interface HabitGoal {
  kind: GoalKind
  /** pro Tag: Menge in `unit` bzw. Minuten */
  target: number
  /** Einheit der Menge („Gläser“, „Seiten“); bei Dauer leer, angezeigt wird „min“ */
  unit: string
  /** So viel bringt ein Tipp auf die Zeile (bei Dauer: Minuten der Schnelltaste) */
  step: number
}

/** Ein Eintrag pro Habit und Tag. Fehlt er, gilt der Tag als nicht erledigt. */
export interface Checkin {
  /** `${habitId}_${date}` – damit gibt es pro Tag höchstens einen Eintrag */
  id: string
  habitId: string
  date: DateStr
  /** Abhaken rückgängig = done: false statt Löschen (für späteren Sync) */
  done: boolean
  /** „Heute nicht möglich“: zählt weder als erledigt noch als verpasst (siehe excuse.ts) */
  excused?: boolean
  reason?: ExcuseReason
  /** optionale kurze Notiz zur Ausnahme */
  reasonNote?: string
  /** Menge bzw. Minuten an diesem Tag (nur bei Gewohnheiten mit Ziel) */
  amount?: number
  updatedAt: number
}

/**
 * Routine: mehrere Gewohnheiten in fester Reihenfolge („Gewohnheiten stapeln“),
 * optional mit Anker („Nach dem Aufstehen“). Eine Gewohnheit steckt in höchstens einer.
 */
export interface Routine {
  id: string
  name: string
  emoji: string
  /** Anker: wonach die Routine beginnt */
  cue?: string
  /** in dieser Reihenfolge */
  habitIds: string[]
  order: number
  deleted: boolean
  createdAt: number
  updatedAt: number
}

/** Abwesenheit von–bis, z. B. Urlaub (Logik: absence.ts). Jeder Tag darin zählt als Ausnahme. */
export interface Absence {
  id: string
  from: DateStr
  /** letzter Tag, einschließlich */
  to: DateStr
  reason: ExcuseReason
  note?: string
  /** nur diese Gewohnheiten; fehlt = alle, auch später angelegte */
  habitIds?: string[]
  deleted: boolean
  createdAt: number
  updatedAt: number
}

/** Stimmung eines Tages: 1 = schlecht … 5 = super (mood.ts) */
export type Mood = 1 | 2 | 3 | 4 | 5

/** Notiz und Stimmung zu einem Tag – unabhängig von einzelnen Habits, höchstens eine pro Tag. */
export interface DayEntry {
  /** = `date` – damit gibt es pro Tag höchstens einen Eintrag (auch nach einem Sync) */
  id: DateStr
  date: DateStr
  /** Leeren = note: '' statt Löschen (für späteren Sync) */
  note: string
  /** fehlt = nicht bewertet */
  mood?: Mood
  updatedAt: number
}

export type TodoScope = 'tag' | 'woche'

export type RepeatRule = 'taeglich' | 'woechentlich' | 'zweiwoechentlich' | 'monatlich' | 'jaehrlich'

/** Erinnerung relativ zum Termin: `days` Tage davor oder danach, um `time` Uhr */
export interface RepeatReminder {
  days: number
  time: string
}

/** Wie ein To-do wiederkommt (Logik: repeat.ts) */
export interface TodoRepeat {
  rule: RepeatRule
  /** Erster Termin: Daran hängen Wochentag und Monatstag, auch nach kurzen Monaten */
  from: DateStr
  /** Die Erinnerungen jedes Termins, auch wenn die aktuellen schon weggeklickt sind */
  reminders: RepeatReminder[]
}

/** To-do für einen bestimmten Tag oder „irgendwann in dieser Woche“ (Logik: todos.ts). */
export interface Todo {
  id: string
  title: string
  scope: TodoScope
  /** scope 'tag': der Tag · scope 'woche': der Montag der Woche */
  date: DateStr
  /**
   * Offene Erinnerungen in Ortszeit 'JJJJ-MM-TTTHH:MM' (Uhrzeit auf der Wanduhr,
   * wie im Kalender), aufsteigend sortiert. Weggeklickte fallen heraus.
   */
  reminders: string[]
  repeat?: TodoRepeat
  /** Kennung der Reihe = id des ersten Termins; fehlt beim ersten Termin selbst */
  seriesId?: string
  /** Auftrag eines großen Ziels, aus dem dieses To-do entstand (bigGoals.ts) */
  goalRef?: { goalId: string; taskId: string }
  done: boolean
  doneAt?: number
  /** Gelöschte To-dos bleiben als „Grabstein“ liegen (für späteren Sync) */
  deleted: boolean
  createdAt: number
  updatedAt: number
}

// ── Ziele ────────────────────────────────────────────────────────────────────

/** Kleiner, konkreter Schritt auf dem Weg zu einem großen Ziel */
export interface GoalTask {
  id: string
  title: string
  done: boolean
  doneAt?: number
  /** In die Woche gelegt: das To-do dazu (Abhaken wirkt in beide Richtungen) */
  todoId?: string
}

/** Etappe eines großen Ziels mit ihren Aufträgen */
export interface Milestone {
  id: string
  title: string
  /** bis wann die Etappe geschafft sein soll */
  due?: DateStr
  tasks: GoalTask[]
}

/** Großes, langfristiges Ziel mit Plan aus Etappen und Aufträgen (Logik: bigGoals.ts) */
export interface BigGoal {
  id: string
  title: string
  emoji: string
  /** Warum es wichtig ist */
  why?: string
  deadline?: DateStr
  /** Ausgangslage – geht in die Anfrage an Claude */
  context?: string
  /** Zeit pro Woche, frei formuliert („3 Stunden“) */
  timePerWeek?: string
  milestones: Milestone[]
  /** Tag, an dem das Ziel als erreicht markiert wurde */
  achievedOn?: DateStr
  order: number
  deleted: boolean
  createdAt: number
  updatedAt: number
}

export type PeriodScope = 'woche' | 'monat' | 'jahr'

/** Ziel für eine Woche oder einen Monat (Logik: periodGoals.ts) */
export interface PeriodGoal {
  id: string
  title: string
  scope: PeriodScope
  /** woche: der Montag · monat: der Monatserste · jahr: der 1. Januar */
  period: DateStr
  /** Mit Zahl („3 × Gym“): erreicht, sobald `amount` sie erreicht; ohne: abhaken */
  target?: number
  unit?: string
  amount?: number
  /**
   * zählt von selbst: 'training' = Trainingstage, 'habit' = abgehakte Tage einer Gewohnheit im Zeitraum. `amount` wird dann
   * nie gespeichert, sondern beim Lesen aus den Sätzen berechnet.
   */
  auto?: 'training' | 'habit'
  /** bei auto = 'habit': welche Gewohnheit gezählt wird (Tage mit Haken) */
  habitId?: string
  /** nur bei Zielen ohne Zahl */
  done: boolean
  doneAt?: number
  order: number
  deleted: boolean
  createdAt: number
  updatedAt: number
}

// ── Training ─────────────────────────────────────────────────────────────────

/** Übung im Trainingstagebuch (Logik: gym.ts) */
export interface Exercise {
  id: string
  name: string
  /** mit Körpergewicht: Gewicht ist Zusatzgewicht, 0 = ohne */
  bodyweight?: boolean
  /** Pause zwischen den Sätzen in Sekunden (fehlt: Standard) – merkt sich die letzte Einstellung */
  restSeconds?: number
  /** eigene Notiz: Sitzeinstellung, Griff, Ausführung … */
  note?: string
  order: number
  deleted: boolean
  createdAt: number
  updatedAt: number
}

/** Workout: benannte Gruppe von Übungen („Arme“, „Brust“) in fester Reihenfolge */
export interface Workout {
  id: string
  name: string
  emoji: string
  exerciseIds: string[]
  /** Wochenplan: an welchen Tagen (0 = Montag … 6 = Sonntag); fehlt/leer = frei im Wechsel */
  days?: number[]
  order: number
  deleted: boolean
  createdAt: number
  updatedAt: number
}

/** Ein Satz: Gewicht × Wiederholungen an einem Tag */
export interface WorkoutSet {
  id: string
  exerciseId: string
  date: DateStr
  /** in kg */
  weight: number
  reps: number
  /** im Rahmen welches Workouts eingetragen (für die Überschrift im Tagebuch) */
  workoutId?: string
  deleted: boolean
  createdAt: number
  updatedAt: number
}

/** Anzeigegröße der Listen auf „Heute“ und „To-dos“ */
export type Density = 'kompakt' | 'normal' | 'gross'
export const DENSITIES: { value: Density; label: string }[] = [
  { value: 'kompakt', label: 'Kompakt' },
  { value: 'normal', label: 'Normal' },
  { value: 'gross', label: 'Groß' },
]
export const isDensity = (v: unknown): v is Density => v === 'kompakt' || v === 'normal' || v === 'gross'

export interface Settings {
  /** Tageswechsel in Stunden nach Mitternacht (0–4) */
  dayStartHour: number
  density: Density
  /** Pausen-Timer nach jedem eingetragenen Satz */
  restTimer: boolean
  /** Ton, wenn die Pause vorbei ist */
  restSound: boolean
  /** Zielgewicht in kg (fehlt: keins) */
  bodyTarget?: number
}

/** Körpergewicht an einem Tag – höchstens ein Wert pro Tag (id = date) */
export interface BodyWeight {
  id: DateStr
  date: DateStr
  /** in kg, eine Nachkommastelle */
  kg: number
  /** gelöscht bleibt als Grabstein (für späteren Sync) */
  deleted: boolean
  updatedAt: number
}

export const DEFAULT_SETTINGS: Settings = { dayStartHour: 0, density: 'normal', restTimer: true, restSound: true }

/** Für die Berechnungen: an welchen Tagen wurde ein Habit erledigt (bzw. ausgesetzt)? */
export type DoneSet = ReadonlySet<DateStr>

/** Leere Menge als Standard für „keine Ausnahmetage“ */
export const NO_DAYS: DoneSet = new Set()
