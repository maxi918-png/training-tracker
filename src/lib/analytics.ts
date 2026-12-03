import { addWeeks, differenceInMinutes, format, isAfter, parseISO, startOfWeek, subHours } from 'date-fns'
import { analyzeRuns, type RunAnalysis, type RunSummary } from './running'
import type { Exercise, MuscleGroup, Snapshot, Workout, WorkoutSet } from './types'

/* ------------------------------------------------------------------ */
/*  Grundformeln                                                       */
/* ------------------------------------------------------------------ */

/** Geschätztes 1RM nach Epley. Bei einer Wiederholung ist es das Gewicht selbst. */
export function e1rm(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0
  return reps === 1 ? weight : weight * (1 + reps / 30)
}

/**
 * Bewegtes Gewicht eines Satzes. Bei Körpergewichtsübungen zählt das eingetragene
 * Körpergewicht (falls im Profil hinterlegt) zum Zusatzgewicht dazu.
 */
export const setVolume = (s: Pick<WorkoutSet, 'weight_kg' | 'reps'>, extraKg = 0) => (s.weight_kg + extraKg) * s.reps

/** Zusätzliche kg pro Wiederholung: Körpergewicht bei Körpergewichtsübungen, sonst 0 */
export const extraLoad = (exercise: Pick<Exercise, 'is_bodyweight'> | undefined, bodyWeight: number) =>
  exercise?.is_bodyweight ? bodyWeight : 0

export type PRKind = 'weight' | 'e1rm' | 'reps'

export const PR_LABEL: Record<PRKind, string> = {
  weight: 'Gewichtsrekord',
  e1rm: '1RM-Rekord',
  reps: 'Wiederholungsrekord',
}

/* ------------------------------------------------------------------ */
/*  Typen des abgeleiteten Index                                       */
/* ------------------------------------------------------------------ */

export interface SessionStat {
  workoutId: string
  date: string
  sortKey: string
  sets: WorkoutSet[]
  maxWeight: number
  bestE1RM: number
  volume: number
  maxReps: number
  /** Schwerster Satz (bei Gleichstand: mehr Wiederholungen) */
  topSet: WorkoutSet
  pr: { weight: boolean; e1rm: boolean; volume: boolean; reps: boolean }
}

export interface BestValue {
  value: number
  date: string
  workoutId: string
  weight: number
  reps: number
}

export interface ExerciseHistory {
  exercise: Exercise
  /** chronologisch, älteste zuerst */
  sessions: SessionStat[]
  best: {
    weight?: BestValue
    e1rm?: BestValue
    volume?: BestValue
    reps?: BestValue
  }
  lastDate: string
}

export interface ExerciseBlock {
  exerciseId: string
  sets: WorkoutSet[]
}

export interface WorkoutSummary {
  workout: Workout
  /** Übungen in Reihenfolge des ersten Satzes */
  blocks: ExerciseBlock[]
  setCount: number
  volume: number
  durationMin: number | null
  muscleGroups: MuscleGroup[]
  title: string
  prCount: number
}

export interface PREvent {
  exerciseId: string
  workoutId: string
  setId: string
  date: string
  sortKey: string
  kind: PRKind
  weight: number
  reps: number
  value: number
}

export interface DataIndex {
  /** Trainings mit mindestens einem Satz, neueste zuerst */
  workouts: WorkoutSummary[]
  workoutById: Map<string, WorkoutSummary>
  histories: Map<string, ExerciseHistory>
  /** Satz-ID → Art des Rekords, den dieser Satz aufgestellt hat */
  prSets: Map<string, PRKind>
  /** neueste zuerst, höchstens ein Eintrag pro Übung und Training */
  prEvents: PREvent[]
  /** alle sichtbaren Übungen, alphabetisch */
  exercises: Exercise[]
  /** zuletzt trainierte Übungen zuerst */
  recentExerciseIds: string[]
  activeWorkout: Workout | null
  /** Körpergewicht aus dem Profil (0 = nicht eingetragen) */
  bodyWeight: number
  /** in der Übungsauswahl ausgeblendete Übungen */
  hidden: Set<string>
  /** Läufe mit Distanzklassen, bereinigter Pace und Trends */
  running: RunAnalysis
  /** Krafttrainings (mit mindestens einem Satz) und Läufe, neueste zuerst */
  activities: Activity[]
}

/** Ein Eintrag im Trainingsverlauf – Krafttraining oder Lauf */
export type Activity =
  | { type: 'workout'; id: string; date: string; sortKey: string; workout: WorkoutSummary }
  | { type: 'run'; id: string; date: string; sortKey: string; run: RunSummary }

/* ------------------------------------------------------------------ */
/*  Hilfsfunktionen                                                    */
/* ------------------------------------------------------------------ */

const collator = new Intl.Collator('de', { sensitivity: 'base' })

export const workoutSortKey = (w: Workout) => `${w.date}|${w.started_at ?? w.created_at}`

/** Sätze innerhalb einer Übung: nach Satznummer, dann Erstellzeit */
export const compareSets = (a: WorkoutSet, b: WorkoutSet) =>
  a.set_number - b.set_number || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)

/** Ein Training gilt als „laufend“, wenn es gestartet, nicht beendet und jünger als 16 h ist. */
export function isActiveWorkout(w: Workout, now = new Date()): boolean {
  if (!w.started_at || w.finished_at) return false
  return isAfter(parseISO(w.started_at), subHours(now, 16))
}

export function groupBlocks(sets: WorkoutSet[]): ExerciseBlock[] {
  const first = new Map<string, string>()
  const byExercise = new Map<string, WorkoutSet[]>()
  for (const s of sets) {
    const list = byExercise.get(s.exercise_id)
    if (list) list.push(s)
    else byExercise.set(s.exercise_id, [s])
    const prev = first.get(s.exercise_id)
    if (!prev || s.created_at < prev) first.set(s.exercise_id, s.created_at)
  }
  return [...byExercise.entries()]
    .sort((a, b) => (first.get(a[0]) ?? '').localeCompare(first.get(b[0]) ?? ''))
    .map(([exerciseId, list]) => ({ exerciseId, sets: list.sort(compareSets) }))
}

function workoutDuration(w: Workout, sets: WorkoutSet[], now: Date): number | null {
  if (!w.started_at) return null
  const start = parseISO(w.started_at)
  let end: Date | null = w.finished_at ? parseISO(w.finished_at) : null
  if (!end) {
    if (isActiveWorkout(w, now)) end = now
    else if (sets.length) end = parseISO(sets.reduce((m, s) => (s.created_at > m ? s.created_at : m), sets[0].created_at))
  }
  if (!end) return null
  const minutes = differenceInMinutes(end, start)
  return minutes >= 0 && minutes < 24 * 60 ? minutes : null
}

function titleFor(groups: MuscleGroup[]): string {
  if (groups.length === 0) return 'Training'
  if (groups.length >= 4) return 'Ganzkörper'
  if (groups.length === 1) return groups[0]
  return `${groups[0]} & ${groups[1]}`
}

/* ------------------------------------------------------------------ */
/*  Index aufbauen                                                     */
/* ------------------------------------------------------------------ */

export function buildIndex(snap: Snapshot, now = new Date(), running?: RunAnalysis): DataIndex {
  const exercises = Object.values(snap.exercises).sort((a, b) => collator.compare(a.name, b.name))
  const bodyWeight = snap.profile?.body_weight_kg ?? 0
  const hidden = new Set(snap.profile?.hidden_exercise_ids ?? [])

  // Sätze pro Training
  const setsByWorkout = new Map<string, WorkoutSet[]>()
  for (const s of Object.values(snap.sets)) {
    if (!snap.workouts[s.workout_id]) continue
    const list = setsByWorkout.get(s.workout_id)
    if (list) list.push(s)
    else setsByWorkout.set(s.workout_id, [s])
  }

  const allWorkouts = Object.values(snap.workouts)
  const chronological = allWorkouts
    .filter((w) => setsByWorkout.has(w.id))
    .sort((a, b) => workoutSortKey(a).localeCompare(workoutSortKey(b)))

  // Verlauf pro Übung (chronologisch) und Rekorde
  const histories = new Map<string, ExerciseHistory>()
  const prSets = new Map<string, PRKind>()
  const prEvents: PREvent[] = []
  const blocksByWorkout = new Map<string, ExerciseBlock[]>()

  for (const w of chronological) {
    const blocks = groupBlocks(setsByWorkout.get(w.id) ?? [])
    blocksByWorkout.set(w.id, blocks)
    const sortKey = workoutSortKey(w)

    for (const block of blocks) {
      const exercise = snap.exercises[block.exerciseId]
      if (!exercise) continue
      let h = histories.get(exercise.id)
      if (!h) {
        h = { exercise, sessions: [], best: {}, lastDate: w.date }
        histories.set(exercise.id, h)
      }
      const hasHistory = h.sessions.length > 0
      const before = {
        weight: h.best.weight?.value ?? 0,
        e1rm: h.best.e1rm?.value ?? 0,
        volume: h.best.volume?.value ?? 0,
        reps: h.best.reps?.value ?? 0,
      }

      // laufende Bestwerte für Rekorde auf Satzebene
      let runWeight = before.weight
      let runE1 = before.e1rm
      let runReps = before.reps
      const sessionPR: Partial<Record<PRKind, WorkoutSet>> = {}

      let maxWeight = 0
      let bestE1RM = 0
      let volume = 0
      let maxReps = 0
      let topSet = block.sets[0]

      const extra = extraLoad(exercise, bodyWeight)
      for (const s of block.sets) {
        const est = e1rm(s.weight_kg, s.reps)
        volume += setVolume(s, extra)
        if (s.weight_kg > topSet.weight_kg || (s.weight_kg === topSet.weight_kg && s.reps > topSet.reps)) topSet = s
        maxWeight = Math.max(maxWeight, s.weight_kg)
        bestE1RM = Math.max(bestE1RM, est)
        maxReps = Math.max(maxReps, s.reps)

        if (hasHistory) {
          let kind: PRKind | null = null
          if (s.weight_kg > 0 && s.weight_kg > runWeight) kind = 'weight'
          else if (est > 0 && est > runE1 + 1e-9) kind = 'e1rm'
          else if (exercise.is_bodyweight && s.reps > runReps) kind = 'reps'
          if (kind) {
            prSets.set(s.id, kind)
            const prev = sessionPR[kind]
            const better =
              !prev ||
              (kind === 'weight' && s.weight_kg > prev.weight_kg) ||
              (kind === 'e1rm' && est > e1rm(prev.weight_kg, prev.reps)) ||
              (kind === 'reps' && s.reps > prev.reps)
            if (better) sessionPR[kind] = s
          }
        }
        runWeight = Math.max(runWeight, s.weight_kg)
        runE1 = Math.max(runE1, est)
        runReps = Math.max(runReps, s.reps)
      }

      const session: SessionStat = {
        workoutId: w.id,
        date: w.date,
        sortKey,
        sets: block.sets,
        maxWeight,
        bestE1RM,
        volume,
        maxReps,
        topSet,
        pr: {
          weight: hasHistory && maxWeight > 0 && maxWeight > before.weight,
          e1rm: hasHistory && bestE1RM > 0 && bestE1RM > before.e1rm + 1e-9,
          volume: hasHistory && volume > 0 && volume > before.volume,
          reps: hasHistory && exercise.is_bodyweight && maxReps > before.reps,
        },
      }
      h.sessions.push(session)
      h.lastDate = w.date

      const mk = (value: number, s: WorkoutSet): BestValue => ({
        value,
        date: w.date,
        workoutId: w.id,
        weight: s.weight_kg,
        reps: s.reps,
      })
      if (maxWeight > 0 && maxWeight > before.weight) h.best.weight = mk(maxWeight, topSet)
      if (bestE1RM > before.e1rm + 1e-9) {
        const s = block.sets.reduce((a, b) => (e1rm(b.weight_kg, b.reps) > e1rm(a.weight_kg, a.reps) ? b : a))
        h.best.e1rm = mk(bestE1RM, s)
      }
      if (volume > before.volume) h.best.volume = mk(volume, topSet)
      if (maxReps > before.reps) {
        const s = block.sets.reduce((a, b) => (b.reps > a.reps ? b : a))
        h.best.reps = mk(maxReps, s)
      }

      // Höchstens ein Ereignis pro Übung und Training: wichtigste Art zuerst
      const pick = sessionPR.weight ? 'weight' : sessionPR.e1rm ? 'e1rm' : sessionPR.reps ? 'reps' : null
      if (pick) {
        const s = sessionPR[pick]!
        prEvents.push({
          exerciseId: exercise.id,
          workoutId: w.id,
          setId: s.id,
          date: w.date,
          sortKey,
          kind: pick,
          weight: s.weight_kg,
          reps: s.reps,
          value: pick === 'weight' ? s.weight_kg : pick === 'e1rm' ? e1rm(s.weight_kg, s.reps) : s.reps,
        })
      }
    }
  }

  // Zusammenfassungen pro Training (neueste zuerst)
  const workouts: WorkoutSummary[] = []
  const workoutById = new Map<string, WorkoutSummary>()
  for (const w of [...chronological].reverse()) {
    const sets = setsByWorkout.get(w.id) ?? []
    const blocks = blocksByWorkout.get(w.id) ?? []
    const groupCount = new Map<MuscleGroup, number>()
    let vol = 0
    let prCount = 0
    for (const s of sets) {
      vol += setVolume(s, extraLoad(snap.exercises[s.exercise_id], bodyWeight))
      if (prSets.has(s.id)) prCount++
      const g = snap.exercises[s.exercise_id]?.muscle_group
      if (g) groupCount.set(g, (groupCount.get(g) ?? 0) + 1)
    }
    const muscleGroups = [...groupCount.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g)
    const summary: WorkoutSummary = {
      workout: w,
      blocks,
      setCount: sets.length,
      volume: vol,
      durationMin: workoutDuration(w, sets, now),
      muscleGroups,
      title: titleFor(muscleGroups),
      prCount,
    }
    workouts.push(summary)
    workoutById.set(w.id, summary)
  }

  // Leere Trainings (z. B. gerade gestartet) trotzdem auffindbar machen
  for (const w of allWorkouts) {
    if (workoutById.has(w.id)) continue
    workoutById.set(w.id, {
      workout: w,
      blocks: [],
      setCount: 0,
      volume: 0,
      durationMin: workoutDuration(w, [], now),
      muscleGroups: [],
      title: 'Training',
      prCount: 0,
    })
  }

  const recentExerciseIds = [...histories.values()]
    .sort((a, b) => {
      const la = a.sessions[a.sessions.length - 1].sortKey
      const lb = b.sessions[b.sessions.length - 1].sortKey
      return lb.localeCompare(la)
    })
    .map((h) => h.exercise.id)

  const activeWorkout =
    allWorkouts
      .filter((w) => isActiveWorkout(w, now))
      .sort((a, b) => (b.started_at ?? '').localeCompare(a.started_at ?? ''))[0] ?? null

  prEvents.sort((a, b) => b.sortKey.localeCompare(a.sortKey))

  const runAnalysis = running ?? analyzeRuns(Object.values(snap.runs ?? {}))
  const activities: Activity[] = [
    ...workouts.map((w) => ({
      type: 'workout' as const,
      id: w.workout.id,
      date: w.workout.date,
      sortKey: workoutSortKey(w.workout),
      workout: w,
    })),
    ...runAnalysis.runs.map((r) => ({ type: 'run' as const, id: r.run.id, date: r.run.date, sortKey: r.sortKey, run: r })),
  ].sort((a, b) => b.sortKey.localeCompare(a.sortKey))

  return {
    workouts,
    workoutById,
    histories,
    prSets,
    prEvents,
    exercises,
    recentExerciseIds,
    activeWorkout,
    bodyWeight,
    hidden,
    running: runAnalysis,
    activities,
  }
}

/* ------------------------------------------------------------------ */
/*  Wochen-Statistiken                                                 */
/* ------------------------------------------------------------------ */

export const weekStart = (d: Date) => startOfWeek(d, { weekStartsOn: 1 })
export const weekKey = (isoDate: string) => format(weekStart(parseISO(isoDate)), 'yyyy-MM-dd')

/** Anzahl (und optional Summe einer Größe) pro Woche, ältere Woche zuerst */
export function weeklyCounts<T extends { date: string }>(items: T[], weeks: number, now = new Date(), value?: (item: T) => number) {
  const counts = new Map<string, { count: number; value: number }>()
  for (const item of items) {
    const k = weekKey(item.date)
    const c = counts.get(k) ?? { count: 0, value: 0 }
    c.count++
    c.value += value ? value(item) : 0
    counts.set(k, c)
  }
  const current = weekStart(now)
  const result: { weekStart: string; count: number; value: number }[] = []
  for (let i = weeks - 1; i >= 0; i--) {
    const k = format(addWeeks(current, -i), 'yyyy-MM-dd')
    result.push({ weekStart: k, ...(counts.get(k) ?? { count: 0, value: 0 }) })
  }
  return result
}

/**
 * Serie in Wochen: aufeinanderfolgende Wochen mit mindestens einem Training.
 * Die laufende Woche zählt mit, bricht die Serie aber nicht, solange sie noch leer ist.
 */
export function streakWeeks(items: { date: string }[], now = new Date()): number {
  const weeks = new Set(items.map((w) => weekKey(w.date)))
  let cursor = weekStart(now)
  let streak = 0
  if (!weeks.has(format(cursor, 'yyyy-MM-dd'))) cursor = addWeeks(cursor, -1)
  while (weeks.has(format(cursor, 'yyyy-MM-dd'))) {
    streak++
    cursor = addWeeks(cursor, -1)
  }
  return streak
}

export function thisWeek<T extends { date: string }>(items: T[], now = new Date()): T[] {
  const k = format(weekStart(now), 'yyyy-MM-dd')
  return items.filter((w) => weekKey(w.date) === k)
}
