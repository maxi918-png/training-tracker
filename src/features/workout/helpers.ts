import { workoutSortKey, type DataIndex, type SessionStat } from '../../lib/analytics'
import type { Exercise, Workout, WorkoutSet } from '../../lib/types'

/** Suche ohne Rücksicht auf Groß-/Kleinschreibung, Umlaute und Bindestriche */
export function normalize(s: string) {
  return s
    .toLocaleLowerCase('de')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[-_/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function matchesQuery(e: Exercise, query: string) {
  const q = normalize(query)
  if (!q) return true
  const name = normalize(e.name)
  return q.split(' ').every((part) => name.includes(part)) || normalize(e.muscle_group).startsWith(q)
}

/** Letzte Einheit dieser Übung vor dem angegebenen Training */
export function previousSession(index: DataIndex, exerciseId: string, workout: Workout): SessionStat | undefined {
  const h = index.histories.get(exerciseId)
  if (!h) return undefined
  const key = workoutSortKey(workout)
  for (let i = h.sessions.length - 1; i >= 0; i--) {
    const s = h.sessions[i]
    if (s.workoutId !== workout.id && s.sortKey < key) return s
  }
  return undefined
}

/** Vorbelegung für einen neuen Satz */
export function prefillFor(
  exercise: Exercise | undefined,
  setsToday: WorkoutSet[],
  previous: SessionStat | undefined,
): { weight: number; reps: number } {
  const last = setsToday[setsToday.length - 1]
  if (last) return { weight: last.weight_kg, reps: last.reps }
  const first = previous?.sets[0]
  if (first) return { weight: first.weight_kg, reps: first.reps }
  return { weight: exercise?.is_bodyweight ? 0 : 20, reps: exercise?.is_bodyweight ? 8 : 10 }
}

export const RPE_VALUES = [6, 7, 7.5, 8, 8.5, 9, 9.5, 10]
