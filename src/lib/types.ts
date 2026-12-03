export const MUSCLE_GROUPS = ['Brust', 'Rücken', 'Beine', 'Schultern', 'Arme', 'Core', 'Sonstiges'] as const

export type MuscleGroup = (typeof MUSCLE_GROUPS)[number]

export interface Profile {
  id: string
  display_name: string
  weekly_goal: number
  created_at: string
  /** Pausen-Timer in Sekunden, 0 = aus. Fehlt bei Daten von vor dem Update → Standard */
  rest_seconds?: number
  /** Körpergewicht in kg – zählt bei Körpergewichtsübungen ins Volumen */
  body_weight_kg?: number | null
  /** Übungen, die in der Übungsauswahl ausgeblendet sind */
  hidden_exercise_ids?: string[]
}

/** Felder des Profils, die die App ändern darf */
export type ProfilePatch = Partial<
  Pick<Profile, 'display_name' | 'weekly_goal' | 'rest_seconds' | 'body_weight_kg' | 'hidden_exercise_ids'>
>

export const DEFAULT_REST_SECONDS = 210

export interface Exercise {
  id: string
  name: string
  muscle_group: MuscleGroup
  is_bodyweight: boolean
  /** null = globale Standard-Übung */
  owner_id: string | null
  created_at: string
}

export interface Workout {
  id: string
  user_id: string
  /** Lokales Datum im Format yyyy-MM-dd */
  date: string
  notes: string | null
  started_at: string | null
  finished_at: string | null
  created_at: string
}

export interface WorkoutSet {
  id: string
  workout_id: string
  user_id: string
  exercise_id: string
  set_number: number
  weight_kg: number
  reps: number
  rpe: number | null
  created_at: string
}

/** Art eines Laufs – beeinflusst, wie er im Pace-Trend berücksichtigt wird */
export type RunKind = 'easy' | 'tempo' | 'interval' | 'race'

export const RUN_KINDS: { value: RunKind; label: string; title: string }[] = [
  { value: 'easy', label: 'Locker', title: 'Lauf' },
  { value: 'tempo', label: 'Tempo', title: 'Tempolauf' },
  { value: 'interval', label: 'Intervalle', title: 'Intervalllauf' },
  { value: 'race', label: 'Wettkampf', title: 'Wettkampf' },
]

/** Ein nachträglich eingetragener Lauf – nur Messwerte, alles Weitere berechnet die App */
export interface Run {
  id: string
  user_id: string
  /** Lokales Datum im Format yyyy-MM-dd */
  date: string
  distance_m: number
  duration_s: number
  elevation_gain_m: number | null
  avg_heart_rate: number | null
  rpe: number | null
  kind: RunKind
  notes: string | null
  created_at: string
}

export interface Snapshot {
  profile: Profile | null
  exercises: Record<string, Exercise>
  workouts: Record<string, Workout>
  sets: Record<string, WorkoutSet>
  /** fehlt in Zwischenspeichern von vor dem Lauf-Update */
  runs: Record<string, Run>
}

export type TableName = 'exercises' | 'workouts' | 'workout_sets' | 'runs'

export type Op =
  | { opId: string; kind: 'upsert'; table: 'exercises'; row: Exercise }
  | { opId: string; kind: 'upsert'; table: 'workouts'; row: Workout }
  | { opId: string; kind: 'upsert'; table: 'workout_sets'; row: WorkoutSet }
  | { opId: string; kind: 'upsert'; table: 'runs'; row: Run }
  | { opId: string; kind: 'delete'; table: TableName; rowId: string }
  | { opId: string; kind: 'profile'; patch: ProfilePatch }

/** Op ohne opId – so wird sie von der App erzeugt */
export type NewOp = Op extends infer T ? (T extends Op ? Omit<T, 'opId'> : never) : never

export const emptySnapshot = (): Snapshot => ({
  profile: null,
  exercises: {},
  workouts: {},
  sets: {},
  runs: {},
})
