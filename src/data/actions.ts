/** Fachliche Aktionen – alles, was die Oberfläche an Daten ändert, läuft hier durch. */
import { todayISO } from '../lib/format'
import { runPostSummary, workoutPostSummary } from '../lib/feed'
import type { Exercise, MuscleGroup, Post, PostSummary, ProfilePatch, Run, Workout, WorkoutSet } from '../lib/types'
import { uuid } from '../lib/uuid'
import { enqueue, useData } from './store'
import { getIndex } from './useIndex'

const nowISO = () => new Date().toISOString()

function requireUser(): string {
  const uid = useData.getState().userId
  if (!uid) throw new Error('Nicht angemeldet')
  return uid
}

/* ---------- Trainings ---------- */

export function startWorkout(opts: { date?: string; live?: boolean } = {}): Workout {
  const live = opts.live ?? true
  const now = nowISO()
  const row: Workout = {
    id: uuid(),
    user_id: requireUser(),
    date: opts.date ?? todayISO(),
    notes: null,
    started_at: live ? now : null,
    finished_at: null,
    created_at: now,
  }
  enqueue({ kind: 'upsert', table: 'workouts', row })
  return row
}

export function updateWorkout(id: string, patch: Partial<Pick<Workout, 'date' | 'notes' | 'started_at' | 'finished_at'>>) {
  const current = useData.getState().local.workouts[id]
  if (!current) return
  enqueue({ kind: 'upsert', table: 'workouts', row: { ...current, ...patch } })
}

export function finishWorkout(id: string) {
  updateWorkout(id, { finished_at: nowISO() })
  const w = useData.getState().local.workouts[id]
  if (w) autoShare({ workoutId: id }, w.date)
}

export function deleteWorkout(id: string) {
  enqueue({ kind: 'delete', table: 'workouts', rowId: id })
}

export function workoutSets(workoutId: string): WorkoutSet[] {
  return Object.values(useData.getState().local.sets).filter((s) => s.workout_id === workoutId)
}

/* ---------- Sätze ---------- */

export function addSet(input: {
  workoutId: string
  exerciseId: string
  weight: number
  reps: number
  rpe?: number | null
}): WorkoutSet {
  const siblings = workoutSets(input.workoutId).filter((s) => s.exercise_id === input.exerciseId)
  const row: WorkoutSet = {
    id: uuid(),
    workout_id: input.workoutId,
    user_id: requireUser(),
    exercise_id: input.exerciseId,
    set_number: siblings.reduce((m, s) => Math.max(m, s.set_number), 0) + 1,
    weight_kg: roundWeight(input.weight),
    reps: Math.round(input.reps),
    rpe: input.rpe ?? null,
    created_at: nowISO(),
  }
  enqueue({ kind: 'upsert', table: 'workout_sets', row })
  return row
}

export function updateSet(id: string, patch: Partial<Pick<WorkoutSet, 'weight_kg' | 'reps' | 'rpe'>>) {
  const current = useData.getState().local.sets[id]
  if (!current) return
  const row = { ...current, ...patch }
  row.weight_kg = roundWeight(row.weight_kg)
  enqueue({ kind: 'upsert', table: 'workout_sets', row })
}

export function duplicateSet(id: string): WorkoutSet | null {
  const s = useData.getState().local.sets[id]
  if (!s) return null
  return addSet({ workoutId: s.workout_id, exerciseId: s.exercise_id, weight: s.weight_kg, reps: s.reps, rpe: s.rpe })
}

/** Löscht einen Satz und nummeriert die folgenden Sätze der Übung neu. */
export function deleteSet(id: string) {
  const s = useData.getState().local.sets[id]
  if (!s) return
  enqueue({ kind: 'delete', table: 'workout_sets', rowId: id })
  const later = workoutSets(s.workout_id)
    .filter((o) => o.exercise_id === s.exercise_id && o.set_number > s.set_number)
    .sort((a, b) => a.set_number - b.set_number)
  for (const o of later) enqueue({ kind: 'upsert', table: 'workout_sets', row: { ...o, set_number: o.set_number - 1 } })
}

/** Alle Sätze einer Übung aus einem Training entfernen */
export function removeExerciseFromWorkout(workoutId: string, exerciseId: string) {
  for (const s of workoutSets(workoutId).filter((x) => x.exercise_id === exerciseId)) {
    enqueue({ kind: 'delete', table: 'workout_sets', rowId: s.id })
  }
}

/* ---------- Übungen ---------- */

export function createExercise(input: { name: string; muscle_group: MuscleGroup; is_bodyweight: boolean }): Exercise {
  const row: Exercise = {
    id: uuid(),
    name: input.name.trim().replace(/\s+/g, ' ').slice(0, 60),
    muscle_group: input.muscle_group,
    is_bodyweight: input.is_bodyweight,
    owner_id: requireUser(),
    created_at: nowISO(),
  }
  enqueue({ kind: 'upsert', table: 'exercises', row })
  return row
}

export function updateExercise(id: string, patch: Partial<Pick<Exercise, 'name' | 'muscle_group' | 'is_bodyweight'>>) {
  const current = useData.getState().local.exercises[id]
  if (!current || !current.owner_id) return
  const row = { ...current, ...patch }
  row.name = row.name.trim().replace(/\s+/g, ' ').slice(0, 60)
  enqueue({ kind: 'upsert', table: 'exercises', row })
}

export function deleteExercise(id: string) {
  enqueue({ kind: 'delete', table: 'exercises', rowId: id })
}

export function isExerciseUsed(id: string) {
  return Object.values(useData.getState().local.sets).some((s) => s.exercise_id === id)
}

/* ---------- Profil ---------- */

export function updateProfile(patch: ProfilePatch) {
  enqueue({ kind: 'profile', patch })
}

/** Übung in der Übungsauswahl aus- oder wieder einblenden (nur für diesen Nutzer) */
export function setExerciseHidden(id: string, hidden: boolean): boolean {
  const profile = useData.getState().local.profile
  // Ohne geladenes Profil würde die Liste auf dem Server überschrieben
  if (!profile) return false
  const current = profile.hidden_exercise_ids ?? []
  if (hidden === current.includes(id)) return true
  const next = hidden ? [...current, id] : current.filter((x) => x !== id)
  enqueue({ kind: 'profile', patch: { hidden_exercise_ids: next } })
  return true
}

/** Mehrere Übungen auf einmal ein- oder ausblenden */
export function setExercisesHidden(ids: string[], hidden: boolean): boolean {
  const profile = useData.getState().local.profile
  if (!profile) return false
  const current = new Set(profile.hidden_exercise_ids ?? [])
  for (const id of ids) {
    if (hidden) current.add(id)
    else current.delete(id)
  }
  enqueue({ kind: 'profile', patch: { hidden_exercise_ids: [...current] } })
  return true
}

/* ---------- Läufe ---------- */

export type RunInput = Pick<Run, 'date' | 'distance_m' | 'duration_s' | 'elevation_gain_m' | 'avg_heart_rate' | 'rpe' | 'kind' | 'notes'>

/** Lauf anlegen (ohne id) oder ändern (mit id) */
export function saveRun(input: RunInput, id?: string): Run {
  const user_id = requireUser()
  const current = id ? useData.getState().local.runs[id] : undefined
  const row: Run = {
    id: current?.id ?? uuid(),
    user_id,
    created_at: current?.created_at ?? nowISO(),
    ...input,
  }
  enqueue({ kind: 'upsert', table: 'runs', row })
  return row
}

export function deleteRun(id: string) {
  enqueue({ kind: 'delete', table: 'runs', rowId: id })
}

/* ---------- Feed ---------- */

/** Training oder Lauf im Feed teilen (oder Beschreibung ändern). Liefert false, wenn es nichts zu teilen gibt. */
export function sharePost(target: { workoutId?: string; runId?: string }, caption?: string | null): boolean {
  const user_id = requireUser()
  const local = useData.getState().local
  const index = getIndex(local)
  const existing = Object.values(local.posts).find(
    (p) => (target.workoutId && p.workout_id === target.workoutId) || (target.runId && p.run_id === target.runId),
  )
  let summary: PostSummary | null = null
  let date = ''
  if (target.workoutId) {
    const w = index.workoutById.get(target.workoutId)
    if (!w || w.setCount === 0) return false
    summary = workoutPostSummary(w, index)
    date = w.workout.date
  } else if (target.runId) {
    const r = index.running.byId.get(target.runId)
    if (!r) return false
    summary = runPostSummary(r)
    date = r.run.date
  }
  if (!summary) return false
  const row: Post = {
    id: existing?.id ?? uuid(),
    user_id,
    workout_id: target.workoutId ?? null,
    run_id: target.runId ?? null,
    activity_date: date,
    summary,
    caption: caption === undefined ? (existing?.caption ?? null) : caption?.trim() ? caption.trim().slice(0, 300) : null,
    created_at: existing?.created_at ?? nowISO(),
  }
  enqueue({ kind: 'upsert', table: 'posts', row })
  return true
}

export function unsharePost(postId: string) {
  enqueue({ kind: 'delete', table: 'posts', rowId: postId })
}

export const postFor = (target: { workoutId?: string; runId?: string }) =>
  Object.values(useData.getState().local.posts).find(
    (p) => (target.workoutId && p.workout_id === target.workoutId) || (target.runId && p.run_id === target.runId),
  )

/** Automatisch teilen, wenn so eingestellt – nur frische Trainings (heute/gestern), nichts Nachgetragenes */
export function autoShare(target: { workoutId?: string; runId?: string }, date: string) {
  const profile = useData.getState().local.profile
  if (profile?.share_mode !== 'auto') return
  const yesterday = new Date(Date.now() - 36 * 3600_000).toISOString().slice(0, 10)
  if (date < yesterday) return
  sharePost(target)
}

/* ---------- Hilfen ---------- */

/** Gewichte auf 0,01 kg runden und begrenzen (Datenbank: numeric(6,2), < 1000) */
export function roundWeight(n: number) {
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.min(999.99, Math.round(n * 100) / 100)
}
