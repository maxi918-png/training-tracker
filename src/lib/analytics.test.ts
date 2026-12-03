import { describe, expect, it } from 'vitest'
import { buildIndex, e1rm, streakWeeks, weeklyCounts } from './analytics'
import { buildCsv } from './csv'
import { parseDecimal } from './format'
import type { Exercise, Snapshot, Workout, WorkoutSet } from './types'
import { applyOp, replay } from '../data/store'

const U = 'user-1'
const bench: Exercise = { id: 'ex-bench', name: 'Bankdrücken', muscle_group: 'Brust', is_bodyweight: false, owner_id: null, created_at: '2025-01-01T00:00:00Z' }
const pullup: Exercise = { id: 'ex-pull', name: 'Klimmzüge', muscle_group: 'Rücken', is_bodyweight: true, owner_id: null, created_at: '2025-01-01T00:00:00Z' }

function workout(id: string, date: string, finished = true): Workout {
  return { id, user_id: U, date, notes: null, started_at: `${date}T17:00:00Z`, finished_at: finished ? `${date}T18:00:00Z` : null, created_at: `${date}T17:00:00Z` }
}
let n = 0
function set(workoutId: string, exerciseId: string, setNumber: number, weight: number, reps: number): WorkoutSet {
  n++
  return { id: `s${n}`, workout_id: workoutId, user_id: U, exercise_id: exerciseId, set_number: setNumber, weight_kg: weight, reps, rpe: null, created_at: `2025-01-01T00:00:${String(n).padStart(2, '0')}Z` }
}

function snapshot(workouts: Workout[], sets: WorkoutSet[]): Snapshot {
  return {
    profile: null,
    exercises: { [bench.id]: bench, [pullup.id]: pullup },
    workouts: Object.fromEntries(workouts.map((w) => [w.id, w])),
    sets: Object.fromEntries(sets.map((s) => [s.id, s])),
    runs: {},
    posts: {},
  }
}

describe('e1rm (Epley)', () => {
  it('entspricht bei einer Wiederholung dem Gewicht', () => expect(e1rm(100, 1)).toBe(100))
  it('rechnet Gewicht × (1 + Wdh./30)', () => expect(e1rm(100, 5)).toBeCloseTo(116.67, 2))
  it('ist 0 ohne Gewicht', () => expect(e1rm(0, 10)).toBe(0))
})

describe('Rekorde', () => {
  const w1 = workout('w1', '2025-03-03')
  const w2 = workout('w2', '2025-03-05')
  const sets = [
    set('w1', bench.id, 1, 80, 8),
    set('w1', bench.id, 2, 80, 8),
    set('w2', bench.id, 1, 82.5, 5), // schwerer → Gewichtsrekord
    set('w2', bench.id, 2, 80, 10), // gleiches Gewicht wie früher, mehr Wdh. → e1RM-Rekord? 80×10=106,7 > 82,5×5=96,25 → ja
    set('w2', bench.id, 3, 70, 8), // kein Rekord
  ]
  const index = buildIndex(snapshot([w1, w2], sets), new Date('2025-03-06T12:00:00Z'))

  it('erstes Training einer Übung ist kein Rekord', () => {
    expect(index.prSets.has(sets[0].id)).toBe(false)
    expect(index.prSets.has(sets[1].id)).toBe(false)
  })
  it('erkennt Gewichts- und 1RM-Rekorde auf Satzebene', () => {
    expect(index.prSets.get(sets[2].id)).toBe('weight')
    expect(index.prSets.get(sets[3].id)).toBe('e1rm')
    expect(index.prSets.has(sets[4].id)).toBe(false)
  })
  it('liefert höchstens ein Rekord-Ereignis pro Übung und Training (wichtigstes zuerst)', () => {
    const events = index.prEvents.filter((e) => e.workoutId === 'w2')
    expect(events).toHaveLength(1)
    expect(events[0].kind).toBe('weight')
  })
  it('berechnet Bestwerte und Einheiten', () => {
    const h = index.histories.get(bench.id)!
    expect(h.sessions).toHaveLength(2)
    expect(h.best.weight?.value).toBe(82.5)
    expect(h.best.e1rm?.value).toBeCloseTo(e1rm(80, 10), 5)
    expect(h.sessions[1].pr.weight).toBe(true)
  })
  it('zählt Wiederholungsrekorde bei Körpergewichtsübungen', () => {
    const s = [set('w1', pullup.id, 1, 0, 8), set('w2', pullup.id, 1, 0, 10)]
    const idx = buildIndex(snapshot([w1, w2], s))
    expect(idx.prSets.get(s[1].id)).toBe('reps')
  })
  it('fasst Trainings zusammen (neueste zuerst, Volumen, Titel)', () => {
    expect(index.workouts.map((w) => w.workout.id)).toEqual(['w2', 'w1'])
    expect(index.workoutById.get('w1')!.volume).toBe(80 * 8 * 2)
    expect(index.workoutById.get('w1')!.title).toBe('Brust')
  })
})

describe('Wochenstatistik', () => {
  const now = new Date('2025-03-12T12:00:00') // Mittwoch
  const ws = [workout('a', '2025-02-24'), workout('b', '2025-03-03'), workout('c', '2025-03-05'), workout('d', '2025-03-10')]
  const sets = ws.map((w) => set(w.id, bench.id, 1, 50, 5))
  const index = buildIndex(snapshot(ws, sets), now)

  it('zählt die Serie in Wochen inklusive der laufenden', () => expect(streakWeeks(index.activities, now)).toBe(3))
  it('bricht die Serie nicht, solange die laufende Woche noch leer ist', () => {
    expect(streakWeeks(index.activities, new Date('2025-03-17T08:00:00'))).toBe(3)
  })
  it('liefert Trainings pro Woche', () => {
    expect(weeklyCounts(index.activities, 3, now).map((w) => w.count)).toEqual([1, 2, 1])
  })
})

describe('Offline-Warteschlange', () => {
  const base = snapshot([workout('w1', '2025-03-03')], [set('w1', bench.id, 1, 50, 5)])
  it('wendet Upserts und Löschungen an', () => {
    const s = set('w1', bench.id, 2, 55, 5)
    const after = replay(base, [
      { opId: '1', kind: 'upsert', table: 'workout_sets', row: s },
      { opId: '2', kind: 'upsert', table: 'workout_sets', row: { ...s, reps: 6 } },
    ])
    expect(after.sets[s.id].reps).toBe(6)
    expect(base.sets[s.id]).toBeUndefined() // unveränderlich
  })
  it('löscht beim Löschen eines Trainings auch dessen Sätze', () => {
    const after = applyOp(base, { opId: '3', kind: 'delete', table: 'workouts', rowId: 'w1' })
    expect(Object.keys(after.workouts)).toHaveLength(0)
    expect(Object.keys(after.sets)).toHaveLength(0)
  })
})

describe('CSV-Export', () => {
  it('nutzt Semikolon und Dezimalkomma und maskiert Sonderzeichen', () => {
    const w = { ...workout('w1', '2025-03-03'), notes: 'Gut; "stark"' }
    const csv = buildCsv(snapshot([w], [set('w1', bench.id, 1, 82.5, 5)]))
    const [header, row] = csv.split('\r\n')
    expect(header.startsWith('Datum;Übung;Muskelgruppe;Satz;Gewicht (kg)')).toBe(true)
    expect(row).toContain('03.03.2025;Bankdrücken;Brust;1;82,5;5;')
    expect(row).toContain('"Gut; ""stark"""')
  })
})

describe('Zahleneingabe', () => {
  it('akzeptiert Komma und Punkt', () => {
    expect(parseDecimal('82,5')).toBe(82.5)
    expect(parseDecimal('82.5')).toBe(82.5)
    expect(Number.isNaN(parseDecimal('abc'))).toBe(true)
  })
})

describe('Körpergewicht und ausgeblendete Übungen', () => {
  const w = workout('wbw', '2025-04-01')
  const sets = [set('wbw', pullup.id, 1, 0, 10), set('wbw', pullup.id, 2, 10, 5), set('wbw', bench.id, 1, 100, 5)]
  const profile = { id: U, display_name: 'Test', weekly_goal: 3, created_at: '2025-01-01T00:00:00Z' }

  it('ohne Körpergewicht zählt bei Klimmzügen nur das Zusatzgewicht', () => {
    const index = buildIndex(snapshot([w], sets))
    expect(index.bodyWeight).toBe(0)
    // 0×10 + 10×5 + 100×5
    expect(index.workoutById.get('wbw')!.volume).toBe(550)
  })

  it('mit Körpergewicht zählt es bei Körpergewichtsübungen dazu – sonst nicht', () => {
    const snap = { ...snapshot([w], sets), profile: { ...profile, body_weight_kg: 80 } }
    const index = buildIndex(snap)
    // (80+0)×10 + (80+10)×5 + 100×5
    expect(index.workoutById.get('wbw')!.volume).toBe(800 + 450 + 500)
    expect(index.histories.get(pullup.id)!.sessions[0].volume).toBe(1250)
    expect(index.histories.get(bench.id)!.sessions[0].volume).toBe(500)
    // Rekorde/Gewichte bleiben beim Zusatzgewicht
    expect(index.histories.get(pullup.id)!.best.weight?.value).toBe(10)
  })

  it('CSV rechnet das Volumen genauso', () => {
    const snap = { ...snapshot([w], sets), profile: { ...profile, body_weight_kg: 80 } }
    const rows = buildCsv(snap).split('\r\n').slice(1)
    const volumes = rows.map((r) => r.split(';')[8]).sort()
    expect(volumes).toEqual(['450', '500', '800'])
  })

  it('liefert ausgeblendete Übungen als Menge, alte Profile ohne Feld gehen auch', () => {
    expect(buildIndex({ ...snapshot([w], sets), profile: { ...profile, hidden_exercise_ids: [bench.id] } }).hidden.has(bench.id)).toBe(true)
    expect(buildIndex({ ...snapshot([w], sets), profile }).hidden.size).toBe(0)
  })

  it('Profil-Änderungen aus der Warteschlange werden lokal angewendet', () => {
    const base = { ...snapshot([w], sets), profile }
    const next = applyOp(base, { opId: 'p1', kind: 'profile', patch: { rest_seconds: 150, hidden_exercise_ids: [pullup.id] } })
    expect(next.profile?.rest_seconds).toBe(150)
    expect(buildIndex(next).hidden.has(pullup.id)).toBe(true)
  })
})
