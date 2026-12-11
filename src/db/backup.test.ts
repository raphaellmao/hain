import { describe, expect, it } from 'vitest'
import { BACKUP_MAX_BYTES, BackupError, parseBackup } from './backup'

const valid = {
  app: 'hain',
  version: 1,
  exportedAt: '2026-10-19T08:00:00.000Z',
  settings: { dayStartHour: 3 },
  habits: [
    {
      id: 'h1', name: 'Lesen', emoji: '📖', color: 'blau', seed: 42, order: 1, startDate: '2026-10-01',
      schedule: [{ from: '2026-10-10', days: [1, 3] }, { from: '2026-10-01', days: [0, 1, 2, 3, 4, 5, 6] }],
      deleted: false, createdAt: 1, updatedAt: 2,
    },
  ],
  checkins: [
    { id: 'h1_2026-10-01', habitId: 'h1', date: '2026-10-01', done: true, updatedAt: 3 },
    { id: 'x_2026-10-01', habitId: 'gibt-es-nicht', date: '2026-10-01', done: true, updatedAt: 3 },
    { habitId: 'h1', date: 'kaputt', done: true },
  ],
}

describe('parseBackup', () => {
  it('liest ein gültiges Backup und räumt auf', () => {
    const b = parseBackup(JSON.stringify(valid))
    expect(b.habits).toHaveLength(1)
    expect(b.habits[0].schedule.map((v) => v.from)).toEqual(['2026-10-01', '2026-10-10']) // sortiert
    expect(b.checkins).toHaveLength(1) // verwaiste und kaputte Einträge fliegen raus
    expect(b.settings.dayStartHour).toBe(3)
  })

  it('liest alte Backups ohne Notizen', () => {
    expect(parseBackup(JSON.stringify(valid)).dayEntries).toEqual([])
  })

  it('übernimmt Notizen und räumt auf', () => {
    const b = parseBackup(
      JSON.stringify({
        ...valid,
        version: 2,
        dayEntries: [
          { id: '2026-10-01', date: '2026-10-01', note: 'Guter Tag', updatedAt: 5 },
          { date: '2026-10-01', note: 'doppelt' },
          { date: '2026-10-02', note: '   ' },
          { date: 'kaputt', note: 'x' },
          { date: '2026-10-03', note: 42 },
        ],
      }),
    )
    expect(b.dayEntries).toEqual([{ id: '2026-10-01', date: '2026-10-01', note: 'Guter Tag', updatedAt: 5 }])
  })

  it('ersetzt unbekannte Farben', () => {
    const b = parseBackup(JSON.stringify({ ...valid, habits: [{ ...valid.habits[0], color: 'neon' }] }))
    expect(b.habits[0].color).toBe('koralle')
  })

  it('lehnt fremde, neuere oder beschädigte Dateien ab', () => {
    expect(() => parseBackup('kein json')).toThrow(BackupError)
    expect(() => parseBackup(JSON.stringify({ ...valid, app: 'andere' }))).toThrow(/kein Hain-Backup/)
    expect(() => parseBackup(JSON.stringify({ ...valid, version: 99 }))).toThrow(/neueren/)
    expect(() => parseBackup(JSON.stringify({ ...valid, habits: [{ id: 'h1' }] }))).toThrow(/beschädigt/)
  })
})

describe('Backup mit To-dos', () => {
  it('liest alte Backups ohne To-dos', () => {
    expect(parseBackup(JSON.stringify(valid)).todos).toEqual([])
  })

  it('übernimmt To-dos und räumt auf', () => {
    const b = parseBackup(
      JSON.stringify({
        ...valid,
        version: 4,
        todos: [
          { id: 'a', title: 'Antrag', scope: 'tag', date: '2026-11-04', reminders: ['2026-11-04T18:00', '2026-11-04T08:00', '2026-11-04T08:00', 'bald'], done: false, deleted: false, createdAt: 1, updatedAt: 2 },
          { id: 'b', title: 'Woche', scope: 'woche', date: '2026-11-04', done: true, doneAt: 9, createdAt: 1, updatedAt: 2 },
          { id: 'a', title: 'doppelt', scope: 'tag', date: '2026-11-04' },
          { id: 'c', title: '   ', scope: 'tag', date: '2026-11-04' },
          { id: 'd', title: 'kaputt', scope: 'monat', date: '2026-11-04' },
          { id: 'e', title: 'kaputt', scope: 'tag', date: 'morgen' },
          { id: 'f', title: 'Ohne Erinnerung', scope: 'tag', date: '2026-11-04' },
        ],
      }),
    )
    expect(b.todos.map((t) => t.id)).toEqual(['a', 'b', 'f'])
    expect(b.todos[0]).toMatchObject({ reminders: ['2026-11-04T08:00', '2026-11-04T18:00'], done: false }) // sortiert, ohne Doppelte
    expect(b.todos[1]).toMatchObject({ date: '2026-11-02', done: true, doneAt: 9 }) // Woche beginnt am Montag
    expect(b.todos[2].reminders).toEqual([])
  })

  it('übernimmt Wiederholungen', () => {
    const base = { scope: 'tag', date: '2026-11-06' }
    const b = parseBackup(
      JSON.stringify({
        ...valid,
        version: 5,
        todos: [
          { ...base, id: 'a', title: 'x', seriesId: 'r', repeat: { rule: 'woechentlich', from: '2026-10-30', reminders: [{ days: 0, time: '18:00' }] } },
          { ...base, id: 'b', title: 'x', repeat: { rule: 'stuendlich', from: '2026-10-30' } },
        ],
      }),
    )
    expect(b.todos[0]).toMatchObject({ seriesId: 'r', repeat: { rule: 'woechentlich', from: '2026-10-30', reminders: [{ days: 0, time: '18:00' }] } })
    expect(b.todos[1]).not.toHaveProperty('repeat')
  })

  it('übernimmt die einzelne Erinnerung aus Format 3', () => {
    const base = { scope: 'tag', date: '2026-11-04' }
    const b = parseBackup(
      JSON.stringify({
        ...valid,
        version: 3,
        todos: [
          { ...base, id: 'offen', title: 'x', remindAt: '2026-11-04T18:00' },
          { ...base, id: 'weggeklickt', title: 'x', remindAt: '2026-11-04T18:00', remindedAt: 5 },
          { ...base, id: 'kaputt', title: 'x', remindAt: 'bald' },
        ],
      }),
    )
    expect(b.todos.map((t) => t.reminders)).toEqual([['2026-11-04T18:00'], [], []])
    expect(b.todos[0]).not.toHaveProperty('remindAt')
  })
})

describe('Backup mit Plan und Routinen', () => {
  it('übernimmt Plan und Routinen, verwirft Unbekanntes und Doppeltes', () => {
    const habits = [
      { ...valid.habits[0], id: 'a', plan: '  Nach dem Dienst ' },
      { ...valid.habits[0], id: 'b' },
    ]
    const b = parseBackup(
      JSON.stringify({
        ...valid,
        version: 10,
        habits,
        checkins: [],
        routines: [
          { id: 'r1', name: 'Morgen', emoji: '🌅', cue: 'Nach dem Aufstehen', habitIds: ['b', 'a', 'gibtsnicht'], order: 1 },
          { id: 'r2', name: 'Doppelt', emoji: '🌙', habitIds: ['a'], order: 2 },
          { id: 'r3', name: '', emoji: '🌙', habitIds: ['b'] },
        ],
      }),
    )
    expect(b.habits.find((h) => h.id === 'a')?.plan).toBe('Nach dem Dienst')
    expect(b.habits.find((h) => h.id === 'b')?.plan).toBeUndefined()
    expect(b.routines.map((r) => [r.id, r.habitIds, r.cue ?? null])).toEqual([['r1', ['b', 'a'], 'Nach dem Aufstehen']])
  })

  it('ältere Backups ohne Routinen gehen weiter', () => {
    expect(parseBackup(JSON.stringify(valid)).routines).toEqual([])
  })
})

describe('Backup mit Stimmung', () => {
  it('übernimmt Stimmungen, auch ohne Notiz, und verwirft Unsinn', () => {
    const b = parseBackup(
      JSON.stringify({
        ...valid,
        version: 9,
        dayEntries: [
          { date: '2026-10-01', note: 'Guter Tag', mood: 5 },
          { date: '2026-10-02', note: '', mood: 2 },
          { date: '2026-10-03', note: '', mood: 9 },
          { date: '2026-10-04', note: 'Nur Text' },
        ],
      }),
    )
    expect(b.dayEntries.map((e) => [e.date, e.mood ?? null, e.note])).toEqual([
      ['2026-10-01', 5, 'Guter Tag'],
      ['2026-10-02', 2, ''],
      ['2026-10-04', null, 'Nur Text'],
    ])
  })
})

describe('Backup mit Archiv', () => {
  it('übernimmt archivierte Gewohnheiten, verwirft kaputte Angaben', () => {
    const b = parseBackup(
      JSON.stringify({
        ...valid,
        version: 8,
        habits: [
          { ...valid.habits[0], archived: { since: '2026-10-20', days: [1, 3] } },
          { ...valid.habits[0], id: 'h2', archived: { since: 'gestern', days: [1] } },
        ],
      }),
    )
    expect(b.habits[0].archived).toEqual({ since: '2026-10-20', days: [1, 3] })
    expect(b.habits[1]).not.toHaveProperty('archived')
  })
})

describe('Backup mit Abwesenheiten', () => {
  it('liest alte Backups ohne Abwesenheiten', () => {
    expect(parseBackup(JSON.stringify(valid)).absences).toEqual([])
  })

  it('übernimmt Abwesenheiten und räumt auf', () => {
    const base = { from: '2026-11-03', to: '2026-11-14', reason: 'urlaub' }
    const b = parseBackup(
      JSON.stringify({
        ...valid,
        version: 7,
        absences: [
          { ...base, id: 'alle', note: 'Ostsee' },
          { ...base, id: 'eine', habitIds: ['h1', 'gibt-es-nicht'] },
          { ...base, id: 'niemand', habitIds: ['gibt-es-nicht'] },
          { ...base, id: 'falschrum', from: '2026-11-20' },
          { ...base, id: 'grund', reason: 'quatsch' },
        ],
      }),
    )
    expect(b.absences.map((a) => a.id)).toEqual(['alle', 'eine', 'grund'])
    expect(b.absences[0]).toMatchObject({ note: 'Ostsee', reason: 'urlaub' })
    expect(b.absences[0]).not.toHaveProperty('habitIds')
    expect(b.absences[1].habitIds).toEqual(['h1'])
    expect(b.absences[2].reason).toBe('sonst')
  })
})

describe('Backup mit Tageszielen', () => {
  it('übernimmt Ziele und Mengen, auch Teilfortschritt', () => {
    const b = parseBackup(
      JSON.stringify({
        ...valid,
        version: 6,
        habits: [{ ...valid.habits[0], goal: { kind: 'menge', target: 8, unit: 'Gläser', step: 1 } }],
        checkins: [
          { habitId: 'h1', date: '2026-10-02', done: true, amount: 8 },
          { habitId: 'h1', date: '2026-10-03', done: false, amount: 3.333333 },
          { habitId: 'h1', date: '2026-10-04', done: false, excused: true, reason: 'krank', amount: 2 },
          { habitId: 'h1', date: '2026-10-05', done: false, amount: -4 },
        ],
      }),
    )
    expect(b.habits[0].goal).toEqual({ kind: 'menge', target: 8, unit: 'Gläser', step: 1 })
    expect(b.checkins[0]).toMatchObject({ done: true, amount: 8 })
    expect(b.checkins[1]).toMatchObject({ done: false, amount: 3.33 })
    expect(b.checkins[2]).toMatchObject({ done: false, excused: true, amount: 2 })
    expect(b.checkins[3]).not.toHaveProperty('amount')
  })

  it('verwirft kaputte Ziele', () => {
    const b = parseBackup(JSON.stringify({ ...valid, habits: [{ ...valid.habits[0], goal: { kind: 'menge', target: 0, unit: 'x', step: 1 } }] }))
    expect(b.habits[0]).not.toHaveProperty('goal')
  })
})

describe('Backup mit Ausnahmetagen', () => {
  it('übernimmt ausgesetzte Tage samt Grund', () => {
    const b = parseBackup(
      JSON.stringify({
        ...valid,
        checkins: [
          { habitId: 'h1', date: '2026-10-02', done: false, excused: true, reason: 'krank', reasonNote: 'Grippe' },
          { habitId: 'h1', date: '2026-10-03', done: false, excused: true, reason: 'quatsch' },
        ],
      }),
    )
    expect(b.checkins[0]).toMatchObject({ done: false, excused: true, reason: 'krank', reasonNote: 'Grippe' })
    expect(b.checkins[1]).toMatchObject({ excused: true, reason: 'sonst' })
  })
})

describe('Backup mit Zielen und Training (Format 11)', () => {
  const b = parseBackup(
    JSON.stringify({
      ...valid,
      version: 11,
      todos: [{ id: 't1', title: '🎯 Schuhe kaufen', scope: 'woche', date: '2026-12-02', reminders: [], goalRef: { goalId: 'g1', taskId: 'k1' }, done: false }],
      bigGoals: [
        {
          id: 'g1', title: ' Halbmarathon ', emoji: '🏃', deadline: '2027-09-01', why: 'Gesundheit', order: 1,
          milestones: [
            { id: 'm1', title: 'Basis', due: '2027-01-31', tasks: [{ id: 'k1', title: 'Schuhe kaufen', done: true, doneAt: 5, todoId: 't1' }, { title: 'ohne id' }] },
            { id: 'm2', title: 'Leer', tasks: [] },
          ],
        },
        { id: 'g2', title: '' },
      ],
      periodGoals: [
        { id: 'p1', title: 'Gym', scope: 'woche', period: '2026-12-02', target: 3, unit: 'Mal', amount: 2, done: false },
        { id: 'p2', title: 'Buch', scope: 'monat', period: '2026-12-01', done: true },
        { id: 'p3', title: 'kaputt', scope: 'quartal', period: '2026-12-01' },
        { id: 'p4', title: '1000 km', scope: 'jahr', period: '2026-12-05', target: 1000, unit: 'km', amount: 420 },
      ],
      exercises: [{ id: 'e1', name: 'Bankdrücken', order: 1 }, { id: 'e2', name: 'Klimmzüge', bodyweight: true }],
      workoutSets: [
        { id: 's1', exerciseId: 'e1', date: '2026-12-02', weight: 80, reps: 8, createdAt: 1 },
        { id: 's2', exerciseId: 'gibtsnicht', date: '2026-12-02', weight: 80, reps: 8 },
        { id: 's3', exerciseId: 'e1', date: '2026-12-02', weight: -5, reps: 8 },
        { id: 's4', exerciseId: 'e2', date: '2026-12-02', weight: 0, reps: 12 },
      ],
    }),
  )
  it('liest große Ziele samt Plan und räumt auf', () => {
    expect(b.bigGoals).toHaveLength(1)
    expect(b.bigGoals[0].title).toBe('Halbmarathon')
    expect(b.bigGoals[0].milestones).toEqual([
      { id: 'm1', title: 'Basis', due: '2027-01-31', tasks: [{ id: 'k1', title: 'Schuhe kaufen', done: true, doneAt: 5, todoId: 't1' }] },
    ])
    expect(b.todos[0].goalRef).toEqual({ goalId: 'g1', taskId: 'k1' })
  })
  it('liest Wochen-, Monats- und Jahresziele (Woche auf den Montag, Jahr auf den 1. Januar)', () => {
    expect(b.periodGoals.map((g) => [g.id, g.period, g.target ?? null, g.amount ?? null, g.done])).toEqual([
      ['p1', '2026-11-30', 3, 2, false],
      ['p2', '2026-12-01', null, null, true],
      ['p4', '2026-01-01', 1000, 420, false],
    ])
  })
  it('liest Übungen und gültige Sätze', () => {
    expect(b.exercises.map((e) => [e.name, !!e.bodyweight])).toEqual([['Bankdrücken', false], ['Klimmzüge', true]])
    expect(b.workoutSets.map((s) => s.id)).toEqual(['s1', 's4'])
  })
  it('ältere Backups haben nichts davon', () => {
    const old = parseBackup(JSON.stringify(valid))
    expect([old.bigGoals, old.periodGoals, old.exercises, old.workoutSets, old.workouts]).toEqual([[], [], [], [], []])
  })
})

describe('Backup mit Workouts (Format 12)', () => {
  const b = parseBackup(
    JSON.stringify({
      ...valid,
      version: 12,
      exercises: [{ id: 'e1', name: 'Bizepscurls', note: ' Kurzhantel, Ellbogen eng ' }, { id: 'e2', name: 'Hammercurls', note: 42 }],
      workouts: [
        { id: 'w1', name: ' Arme ', emoji: '💪', exerciseIds: ['e1', 'gibtsnicht', 'e2', 'e1'], order: 1 },
        { id: 'w2', name: '', exerciseIds: [] },
        { id: 'w3', name: 'Ohne Symbol', exerciseIds: 'kaputt' },
      ],
      workoutSets: [
        { id: 's1', exerciseId: 'e1', date: '2026-12-05', weight: 20, reps: 10, workoutId: 'w1' },
        { id: 's2', exerciseId: 'e2', date: '2026-12-05', weight: 16, reps: 10, workoutId: 'weg' },
      ],
    }),
  )
  it('liest Workouts, nur mit vorhandenen Übungen, ohne Doppelte', () => {
    expect(b.workouts.map((w) => [w.name, w.emoji, w.exerciseIds])).toEqual([
      ['Arme', '💪', ['e1', 'e2']],
      ['Ohne Symbol', '💪', []],
    ])
  })
  it('Satz behält sein Workout nur, wenn es das gibt', () => {
    expect(b.workoutSets.map((s) => s.workoutId ?? null)).toEqual(['w1', null])
  })
  it('Notiz zur Übung: Text bleibt (getrimmt), Unsinn fällt weg', () => {
    expect(b.exercises.map((e) => e.note ?? null)).toEqual(['Kurzhantel, Ellbogen eng', null])
  })
})

describe('Backup: automatische Ziele, Pausen, Trainings-Einstellungen', () => {
  const b = parseBackup(
    JSON.stringify({
      ...valid,
      version: 12,
      settings: { dayStartHour: 2, density: 'gross', restTimer: false },
      periodGoals: [
        { id: 'a', title: 'Gym', scope: 'woche', period: '2026-11-30', target: 3, unit: 'Mal', amount: 99, auto: 'training' },
        { id: 'b', title: 'Ohne Zahl', scope: 'woche', period: '2026-11-30', auto: 'training' },
        { id: 'c', title: 'Lesen', scope: 'woche', period: '2026-11-30', target: 5, auto: 'habit', habitId: 'h1', amount: 3 },
        { id: 'd', title: 'Weg', scope: 'woche', period: '2026-11-30', target: 5, auto: 'habit', habitId: 'gibtsnicht' },
      ],
      exercises: [{ id: 'e1', name: 'Kreuzheben', restSeconds: 180 }, { id: 'e2', name: 'Curls', restSeconds: 5 }],
    }),
  )
  it('automatisches Ziel: Kennzeichen bleibt, gespeicherte Zahl wird verworfen', () => {
    expect(b.periodGoals.map((g) => [g.id, g.auto ?? null, g.amount ?? null])).toEqual([
      ['a', 'training', null],
      ['b', null, null],
      ['c', 'habit', null],
      ['d', null, null],
    ])
    expect(b.periodGoals.find((g) => g.id === 'c')?.habitId).toBe('h1')
  })
  it('Pause je Übung nur im erlaubten Bereich', () => {
    expect(b.exercises.map((e) => e.restSeconds ?? null)).toEqual([180, null])
  })
  it('Einstellungen: Timer aus, Ton fehlt → an', () => {
    expect(b.settings).toEqual({ dayStartHour: 2, density: 'gross', restTimer: false, restSound: true })
  })
})

describe('Backup: Schutz vor kaputten oder manipulierten Dateien', () => {
  const habit = valid.habits[0]
  const withHabits = (habits: unknown[]) => JSON.stringify({ ...valid, habits, checkins: [] })
  it('doppelte Gewohnheit → klare Meldung', () => {
    expect(() => parseBackup(withHabits([habit, habit]))).toThrow(/doppelt/)
  })
  it('Kennung mit Zeilenumbruch oder Riesenlänge → beschädigt', () => {
    expect(() => parseBackup(withHabits([{ ...habit, id: 'a\nb' }]))).toThrow(/beschädigt/)
    expect(() => parseBackup(withHabits([{ ...habit, id: 'x'.repeat(65) }]))).toThrow(/beschädigt/)
  })
  it('Name gekürzt, Farbe nur aus der eigenen Liste', () => {
    const b = parseBackup(withHabits([{ ...habit, name: 'L'.repeat(5000), color: 'constructor' }]))
    expect(b.habits[0].name).toHaveLength(40)
    expect(b.habits[0].color).toBe('koralle')
  })
  it('zu groß → abgelehnt, bevor geparst wird', () => {
    expect(() => parseBackup(' '.repeat(BACKUP_MAX_BYTES + 1))).toThrow(/zu groß/)
  })
  it('To-do mit unsauberer Kennung fällt weg', () => {
    const b = parseBackup(JSON.stringify({ ...valid, todos: [{ id: 'ok-1', title: 'A', scope: 'tag', date: '2026-11-04', reminders: [] }, { id: 'böse\r\nUID', title: 'B', scope: 'tag', date: '2026-11-04', reminders: [] }] }))
    expect(b.todos.map((t) => t.id)).toEqual(['ok-1'])
  })
})

describe('Backup: Körpergewicht (Format 13)', () => {
  const b = parseBackup(
    JSON.stringify({
      ...valid,
      version: 13,
      settings: { dayStartHour: 0, bodyTarget: 78.04 },
      bodyWeights: [
        { date: '2026-12-01', kg: 84.26 },
        { date: '2026-12-01', kg: 90 },
        { date: '2026-12-02', kg: 5 },
        { date: 'gestern', kg: 80 },
        { date: '2026-12-03', kg: 83.9, updatedAt: 7 },
      ],
    }),
  )
  it('ein Wert pro Tag, gerundet, unplausible fallen weg', () => {
    expect(b.bodyWeights.map((w) => [w.id, w.kg])).toEqual([
      ['2026-12-01', 84.3],
      ['2026-12-03', 83.9],
    ])
  })
  it('Zielgewicht aus den Einstellungen', () => {
    expect(b.settings.bodyTarget).toBe(78)
  })
  it('ältere Backups: kein Gewicht', () => {
    expect(parseBackup(JSON.stringify(valid)).bodyWeights).toEqual([])
  })
})
