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
  /** Feed: Trainings automatisch teilen oder nur von Hand (null = noch nicht entschieden) */
  share_mode?: 'auto' | 'manual' | null
  /** Mitteilungen bei Likes, Kommentaren und neuen Freunden */
  notify_social?: boolean
}

/** Felder des Profils, die die App ändern darf */
export type ProfilePatch = Partial<
  Pick<
    Profile,
    'display_name' | 'weekly_goal' | 'rest_seconds' | 'body_weight_kg' | 'hidden_exercise_ids' | 'share_mode' | 'notify_social'
  >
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

/** Was Freunde von einem Training sehen – eine Zusammenfassung, nie die Rohdaten */
export type PostSummary =
  | {
      v: 1
      type: 'workout'
      title: string
      durationMin: number | null
      sets: number
      volume: number
      exercises: { name: string; sets: number; best: string }[]
      prs: { name: string; label: string; value: string }[]
    }
  | {
      v: 1
      type: 'run'
      title: string
      distance_m: number
      duration_s: number
      pace: number
      elevation_gain_m: number | null
      avg_heart_rate: number | null
      kind: RunKind
      className: string | null
      classPace: number | null
      record: boolean
    }

/** Eigener Beitrag im Feed (Freunde sehen ihn über get_feed) */
export interface Post {
  id: string
  user_id: string
  workout_id: string | null
  run_id: string | null
  activity_date: string
  summary: PostSummary
  caption: string | null
  created_at: string
}

export interface Snapshot {
  profile: Profile | null
  exercises: Record<string, Exercise>
  workouts: Record<string, Workout>
  sets: Record<string, WorkoutSet>
  /** fehlt in Zwischenspeichern von vor dem Lauf-Update */
  runs: Record<string, Run>
  /** eigene Feed-Beiträge (fehlt in Zwischenspeichern von vor dem Feed-Update) */
  posts: Record<string, Post>
}

export type TableName = 'exercises' | 'workouts' | 'workout_sets' | 'runs' | 'posts'

export type Op =
  | { opId: string; kind: 'upsert'; table: 'exercises'; row: Exercise }
  | { opId: string; kind: 'upsert'; table: 'workouts'; row: Workout }
  | { opId: string; kind: 'upsert'; table: 'workout_sets'; row: WorkoutSet }
  | { opId: string; kind: 'upsert'; table: 'runs'; row: Run }
  | { opId: string; kind: 'upsert'; table: 'posts'; row: Post }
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
  posts: {},
})
