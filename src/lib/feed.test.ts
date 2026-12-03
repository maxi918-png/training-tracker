import { describe, expect, it } from 'vitest'
import { buildIndex } from './analytics'
import { formatCode, initials, isValidCode, normalizeCode, runPostSummary, timeAgo, workoutPostSummary } from './feed'
import { analyzeRuns } from './running'
import { emptySnapshot, type Exercise, type Run, type Snapshot, type Workout, type WorkoutSet } from './types'
import { applyOp } from '../data/store'

const bench: Exercise = { id: 'ex-b', name: 'Bankdrücken', muscle_group: 'Brust', is_bodyweight: false, owner_id: null, created_at: '2025-01-01T00:00:00Z' }
const w = (id: string, date: string): Workout => ({ id, user_id: 'u', date, notes: null, started_at: `${date}T17:00:00Z`, finished_at: `${date}T18:00:00Z`, created_at: `${date}T17:00:00Z` })
let n = 0
const set = (wid: string, kg: number, reps: number): WorkoutSet => ({ id: `s${++n}`, workout_id: wid, user_id: 'u', exercise_id: bench.id, set_number: n, weight_kg: kg, reps, rpe: null, created_at: `2025-01-01T00:00:${String(n).padStart(2, '0')}Z` })

describe('Feed-Zusammenfassungen', () => {
  const snap: Snapshot = {
    ...emptySnapshot(),
    exercises: { [bench.id]: bench },
    workouts: { a: w('a', '2025-03-01'), b: w('b', '2025-03-04') },
    sets: Object.fromEntries([set('a', 80, 8), set('b', 80, 8), set('b', 85, 5)].map((s) => [s.id, s])),
  }
  const index = buildIndex(snap)

  it('Training: Titel, Kennzahlen, bester Satz und Rekorde – keine Rohdaten', () => {
    const s = workoutPostSummary(index.workoutById.get('b')!, index)
    expect(s.type).toBe('workout')
    if (s.type !== 'workout') return
    expect(s.title).toBe('Brust')
    expect(s.sets).toBe(2)
    expect(s.exercises[0]).toEqual({ name: 'Bankdrücken', sets: 2, best: '85 kg × 5' })
    expect(s.prs[0].label).toBe('Gewichtsrekord')
    expect(JSON.stringify(s)).not.toContain('"id"')
  })

  it('Lauf: Strecke, Zeit, Pace, Klasse', () => {
    const r: Run = { id: 'r1', user_id: 'u', date: '2025-03-02', distance_m: 10200, duration_s: 3133, elevation_gain_m: 85, avg_heart_rate: 150, rpe: null, kind: 'easy', notes: 'privat', created_at: '2025-03-02T18:00:00Z' }
    const s = runPostSummary(analyzeRuns([r]).byId.get('r1')!)
    expect(s).toMatchObject({ type: 'run', title: 'Lauf', distance_m: 10200, pace: 307, className: '10-km-Klasse' })
    expect(JSON.stringify(s)).not.toContain('privat')
  })

  it('Training löschen nimmt den Beitrag lokal mit', () => {
    const post = { id: 'p1', user_id: 'u', workout_id: 'a', run_id: null, activity_date: '2025-03-01', summary: workoutPostSummary(index.workoutById.get('a')!, index), caption: null, created_at: '2025-03-01T19:00:00Z' }
    let s = applyOp(snap, { opId: '1', kind: 'upsert', table: 'posts', row: post })
    expect(Object.keys(s.posts)).toEqual(['p1'])
    s = applyOp(s, { opId: '2', kind: 'delete', table: 'workouts', rowId: 'a' })
    expect(Object.keys(s.posts)).toEqual([])
  })
})

describe('Freundes-Codes und Anzeige', () => {
  it('säubert Eingaben und prüft das Alphabet', () => {
    expect(normalizeCode('k7qx-2m9p')).toBe('K7QX2M9P')
    expect(normalizeCode(' K7QX 2M9P ')).toBe('K7QX2M9P')
    expect(isValidCode('K7QX2M9P')).toBe(true)
    expect(isValidCode('K7QX2M9')).toBe(false)
    expect(isValidCode('O0I1ABCD')).toBe(false)
    expect(formatCode('K7QX2M9P')).toBe('K7QX-2M9P')
  })
  it('Initialen und relative Zeit', () => {
    expect(initials('Max Mustermann')).toBe('MM')
    expect(initials('lena')).toBe('L')
    const now = Date.parse('2025-03-10T12:00:00Z')
    expect(timeAgo('2025-03-10T11:59:30Z', now)).toBe('gerade eben')
    expect(timeAgo('2025-03-10T11:15:00Z', now)).toBe('vor 45 Min.')
    expect(timeAgo('2025-03-10T07:00:00Z', now)).toBe('vor 5 Std.')
    expect(timeAgo('2025-03-09T10:00:00Z', now)).toBe('gestern')
    expect(timeAgo('2025-03-06T10:00:00Z', now)).toBe('vor 4 Tagen')
  })
})
