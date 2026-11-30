/** Kurzlebiger Zustand rund ums laufende Training (nur auf diesem Gerät). */
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

interface RestTimer {
  endsAt: number
  duration: number
}

interface SessionState {
  /** Übungen, die einem Training hinzugefügt wurden, aber noch keinen Satz haben */
  pendingExercises: Record<string, string[]>
  /** aufgeklappte Übung pro Training */
  focused: Record<string, string | undefined>
  rest: RestTimer | null
  addPending: (workoutId: string, exerciseId: string) => void
  removePending: (workoutId: string, exerciseId: string) => void
  clearWorkout: (workoutId: string) => void
  setFocused: (workoutId: string, exerciseId: string | undefined) => void
  startRest: (seconds: number) => void
  extendRest: (seconds: number) => void
  stopRest: () => void
}

export const useSession = create<SessionState>()(
  persist(
    (set, get) => ({
      pendingExercises: {},
      focused: {},
      rest: null,
      addPending: (w, e) => {
        const list = get().pendingExercises[w] ?? []
        if (list.includes(e)) return
        set({ pendingExercises: { ...get().pendingExercises, [w]: [...list, e] } })
      },
      removePending: (w, e) => {
        const list = get().pendingExercises[w]
        if (!list) return
        set({ pendingExercises: { ...get().pendingExercises, [w]: list.filter((x) => x !== e) } })
      },
      clearWorkout: (w) => {
        const pendingExercises = { ...get().pendingExercises }
        const focused = { ...get().focused }
        delete pendingExercises[w]
        delete focused[w]
        set({ pendingExercises, focused, rest: null })
      },
      setFocused: (w, e) => set({ focused: { ...get().focused, [w]: e } }),
      startRest: (seconds) => set({ rest: { endsAt: Date.now() + seconds * 1000, duration: seconds } }),
      extendRest: (seconds) => {
        const r = get().rest
        if (!r) return
        const endsAt = Math.max(Date.now(), r.endsAt) + seconds * 1000
        set({ rest: { endsAt, duration: Math.max(r.duration, Math.ceil((endsAt - Date.now()) / 1000)) } })
      },
      stopRest: () => set({ rest: null }),
    }),
    {
      name: 'satzbuch-session',
      storage: createJSONStorage(() => localStorage),
      version: 1,
    },
  ),
)
