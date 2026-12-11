import Dexie, { type EntityTable } from 'dexie'
import type { Absence, BigGoal, Checkin, DayEntry, Exercise, Habit, PeriodGoal, Routine, Todo, Workout, WorkoutSet, BodyWeight } from '../domain/types'

/** Schlüssel-Wert-Ablage für Einstellungen und Kleinkram (z. B. letztes Backup). */
export interface MetaEntry {
  key: string
  value: unknown
}

/**
 * Die lokale Datenbank (IndexedDB über Dexie).
 *
 * Schema-Änderungen später IMMER als neue Version anhängen, nie die alte
 * ändern – Dexie migriert dann vorhandene Daten automatisch. In einer neuen
 * Version stehen nur die Tabellen, die neu sind oder sich ändern.
 *
 * In `stores` stehen nur die Felder, nach denen gesucht/sortiert wird
 * (Indizes) – gespeichert werden trotzdem alle Felder der Objekte.
 */
class HainDB extends Dexie {
  habits!: EntityTable<Habit, 'id'>
  checkins!: EntityTable<Checkin, 'id'>
  meta!: EntityTable<MetaEntry, 'key'>
  dayEntries!: EntityTable<DayEntry, 'id'>
  todos!: EntityTable<Todo, 'id'>
  absences!: EntityTable<Absence, 'id'>
  routines!: EntityTable<Routine, 'id'>
  bigGoals!: EntityTable<BigGoal, 'id'>
  periodGoals!: EntityTable<PeriodGoal, 'id'>
  exercises!: EntityTable<Exercise, 'id'>
  workoutSets!: EntityTable<WorkoutSet, 'id'>
  workouts!: EntityTable<Workout, 'id'>
  bodyWeights!: EntityTable<BodyWeight, 'id'>

  constructor() {
    super('hain')
    this.version(1).stores({
      habits: 'id, order, updatedAt',
      checkins: 'id, habitId, date, updatedAt',
      meta: 'key',
    })
    // Notizen pro Tag
    this.version(2).stores({
      dayEntries: 'id, date, updatedAt',
    })
    // To-dos für Tag und Woche
    this.version(3).stores({
      todos: 'id, date, updatedAt',
    })
    // Mehrere Erinnerungen pro To-do statt einer: Offene bleiben, weggeklickte waren erledigt
    this.version(4)
      .stores({
        todos: 'id, date, updatedAt',
      })
      .upgrade((tx) =>
        tx
          .table('todos')
          .toCollection()
          .modify((t) => {
            t.reminders = t.remindAt && !t.remindedAt ? [t.remindAt] : []
            delete t.remindAt
            delete t.remindedAt
          }),
      )
    // Abwesenheiten von–bis
    this.version(5).stores({
      absences: 'id, from, to, updatedAt',
    })
    // Routinen (Gewohnheiten stapeln)
    this.version(6).stores({
      routines: 'id, order, updatedAt',
    })
    // Große Ziele, Wochen- und Monatsziele, Trainingstagebuch
    this.version(7).stores({
      bigGoals: 'id, order, updatedAt',
      periodGoals: 'id, period, updatedAt',
      exercises: 'id, order, updatedAt',
      workoutSets: 'id, exerciseId, date, updatedAt',
    })
    // v8: Workouts (Übungen unter einer Überschrift)
    this.version(8).stores({
      workouts: 'id, order, updatedAt',
    })
    // v9: Körpergewicht (ein Wert pro Tag)
    this.version(9).stores({
      bodyWeights: 'id, date',
    })
  }
}

export const db = new HainDB()
