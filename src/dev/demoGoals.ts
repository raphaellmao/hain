/**
 * Demo-Daten für Ziele und Training (nur Entwicklung). Fügt nur hinzu, was es
 * noch nicht gibt – feste Kennungen, also mehrfach aufrufbar.
 */
import { db } from '../db/schema'
import { addDays, startOfWeek, type DateStr } from '../domain/dates'
import { periodOf } from '../domain/periodGoals'
import type { BigGoal, Exercise, PeriodGoal, Workout, WorkoutSet } from '../domain/types'

export async function hainDemoGoals(today: DateStr) {
  const now = Date.now()
  const base = { deleted: false, createdAt: now, updatedAt: now }
  const t = (id: string, title: string, done = false) => ({ id, title, done, ...(done ? { doneAt: now - 86_400_000 } : {}) })

  const goal: BigGoal = {
    id: 'demo-goal-1',
    title: 'Halbmarathon unter 2 Stunden',
    emoji: '🏃',
    why: 'Ich will mir beweisen, dass ich dranbleiben kann.',
    deadline: addDays(today, 240),
    context: 'Laufe 2× pro Woche 5 km, Bestzeit 10 km: 58 min.',
    timePerWeek: '4 Stunden',
    milestones: [
      { id: 'demo-m1', title: 'Grundlagen schaffen', due: addDays(today, 30), tasks: [t('demo-t1', 'Laufschuhe im Fachgeschäft anpassen lassen', true), t('demo-t2', 'Trainingsplan für 10 km ausdrucken', true), t('demo-t3', '3× pro Woche 30 Minuten locker laufen'), t('demo-t4', 'Ruhepuls eine Woche lang messen')] },
      { id: 'demo-m2', title: 'Umfang steigern', due: addDays(today, 90), tasks: [t('demo-t5', 'Langen Lauf auf 12 km steigern'), t('demo-t6', 'Lauftreff ausprobieren'), t('demo-t7', 'Intervalltraining einbauen')] },
      { id: 'demo-m3', title: 'Wettkampf vorbereiten', due: addDays(today, 230), tasks: [t('demo-t8', 'Halbmarathon anmelden'), t('demo-t9', 'Testlauf über 18 km'), t('demo-t10', 'Verpflegung beim langen Lauf testen')] },
    ],
    order: 1,
    ...base,
  }

  const week = periodOf('woche', today)
  const month = periodOf('monat', today)
  const pg = (id: string, scope: 'woche' | 'monat', title: string, extra: Partial<PeriodGoal>, order: number): PeriodGoal => ({
    id, title, scope, period: scope === 'woche' ? week : month, done: false, order, ...base, ...extra,
  })
  const periodGoals: PeriodGoal[] = [
    pg('demo-pg1', 'woche', 'Gym', { target: 3, unit: 'Mal', amount: 2 }, 1),
    pg('demo-pg2', 'woche', 'Steuererklärung abschicken', {}, 2),
    pg('demo-pg3', 'monat', 'Laufen', { target: 60, unit: 'km', amount: 18 }, 1),
    pg('demo-pg4', 'monat', 'Ein Buch fertig lesen', { done: true, doneAt: now }, 2),
    { ...pg('demo-pg5', 'woche', 'Zimmer aufräumen', { done: true }, 1), period: addDays(week, -7) },
    { ...pg('demo-pg6', 'woche', 'Arzttermin machen', {}, 2), period: addDays(week, -7) },
  ]

  const exercises: Exercise[] = [
    { id: 'demo-ex1', name: 'Bankdrücken', order: 1, ...base },
    { id: 'demo-ex2', name: 'Kniebeugen', order: 2, ...base },
    { id: 'demo-ex3', name: 'Klimmzüge', bodyweight: true, order: 3, ...base },
  ]
  const workouts: Workout[] = [
    { id: 'demo-wo1', name: 'Oberkörper', emoji: '💪', exerciseIds: ['demo-ex1', 'demo-ex3'], order: 1, ...base },
    { id: 'demo-wo2', name: 'Beine', emoji: '🦵', exerciseIds: ['demo-ex2'], order: 2, ...base },
  ]
  const workoutOf: Record<string, string> = { 'demo-ex1': 'demo-wo1', 'demo-ex3': 'demo-wo1', 'demo-ex2': 'demo-wo2' }
  const sets: WorkoutSet[] = []
  let n = 0
  const add = (exerciseId: string, date: DateStr, weight: number, reps: number) =>
    sets.push({ id: `demo-set-${++n}`, exerciseId, date, weight, reps, workoutId: workoutOf[exerciseId], deleted: false, createdAt: now - 1e9 + n * 1000, updatedAt: now })
  // Vier Trainings, langsam stärker – das letzte vor drei Tagen
  const days = [21, 14, 7, 3].map((d) => addDays(startOfWeek(today) === today ? addDays(today, -1) : today, -d))
  days.forEach((d, i) => {
    for (let s = 0; s < 3; s++) add('demo-ex1', d, 70 + i * 2.5, s === 2 ? 7 : 8)
    for (let s = 0; s < 3; s++) add('demo-ex2', d, 90 + i * 5, 6)
    for (let s = 0; s < 3; s++) add('demo-ex3', d, 0, 6 + i - (s === 2 ? 1 : 0))
  })

  await db.transaction('rw', [db.bigGoals, db.periodGoals, db.exercises, db.workoutSets, db.workouts, db.bodyWeights], async () => {
    if (!(await db.bigGoals.get(goal.id))) await db.bigGoals.put(goal)
    for (const g of periodGoals) if (!(await db.periodGoals.get(g.id))) await db.periodGoals.put(g)
    for (const e of exercises) if (!(await db.exercises.get(e.id))) await db.exercises.put(e)
    for (const s of sets) if (!(await db.workoutSets.get(s.id))) await db.workoutSets.put(s)
    for (const w of workouts) if (!(await db.workouts.get(w.id))) await db.workouts.put(w)
    // Körpergewicht: 60 Tage, langsam runter, mit Tagesschwankung, nicht jeden Tag gewogen
    if ((await db.bodyWeights.count()) === 0) {
      for (let i = 60; i >= 0; i--) {
        if (i % 3 === 1) continue
        const date = addDays(today, -i)
        const kg = Math.round((82.4 + i * 0.06 + Math.sin(i * 1.7) * 0.5) * 10) / 10
        await db.bodyWeights.put({ id: date, date, kg, deleted: false, updatedAt: now })
      }
    }
  })
}
