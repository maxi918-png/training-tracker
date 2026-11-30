import { AnimatePresence } from 'motion/react'
import { Dumbbell, Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/Feedback'
import { useSession } from '../../data/session'
import { useIndex } from '../../data/useIndex'
import type { Workout } from '../../lib/types'
import { ExerciseCard } from './ExerciseCard'
import { ExercisePicker } from './ExercisePicker'

interface Props {
  workout: Workout
  live: boolean
  /** Übungsauswahl direkt öffnen (z. B. nach „Training starten“) */
  openPicker?: boolean
}

/** Liste der Übungen eines Trainings mit Satz-Eingabe – für laufende und vergangene Trainings */
export function WorkoutEditor({ workout, live, openPicker }: Props) {
  const index = useIndex()
  const summary = index.workoutById.get(workout.id)
  const order = useSession((s) => s.pendingExercises[workout.id])
  const focused = useSession((s) => s.focused[workout.id])
  const addPending = useSession((s) => s.addPending)
  const removePending = useSession((s) => s.removePending)
  const setFocused = useSession((s) => s.setFocused)
  const [picker, setPicker] = useState(Boolean(openPicker))
  const [scrollTo, setScrollTo] = useState<string | null>(null)

  // Auch öffnen, wenn der Wunsch erst nach dem ersten Rendern ankommt (Start im Training-Tab)
  useEffect(() => {
    if (openPicker) setPicker(true)
  }, [openPicker])

  const blocks = useMemo(() => summary?.blocks ?? [], [summary])

  // Reihenfolge: wie hinzugefügt, danach Übungen, die nur in den Daten stehen (z. B. von einem anderen Gerät)
  const ids = useMemo(() => {
    const withSets = new Set(blocks.map((b) => b.exerciseId))
    const list = (order ?? []).filter((id) => index.exercises.some((e) => e.id === id))
    for (const b of blocks) if (!list.includes(b.exerciseId)) list.push(b.exerciseId)
    return list.filter((id) => withSets.has(id) || order?.includes(id))
  }, [blocks, order, index.exercises])

  const current = focused === '' ? null : focused && ids.includes(focused) ? focused : (ids[ids.length - 1] ?? null)

  useEffect(() => {
    if (!scrollTo) return
    const t = setTimeout(() => {
      document.getElementById(`exercise-${scrollTo}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      setScrollTo(null)
    }, 320)
    return () => clearTimeout(t)
  }, [scrollTo])

  return (
    <>
      <div className="flex flex-col gap-3">
        <AnimatePresence initial={false}>
          {ids.map((id) => (
            <div key={id} id={`exercise-${id}`} className="scroll-mt-[calc(env(safe-area-inset-top)+64px)]">
              <ExerciseCard
                workout={workout}
                exerciseId={id}
                sets={blocks.find((b) => b.exerciseId === id)?.sets ?? []}
                expanded={current === id}
                onToggle={() => setFocused(workout.id, current === id ? '' : id)}
                live={live}
                onRemoved={() => removePending(workout.id, id)}
              />
            </div>
          ))}
        </AnimatePresence>
      </div>

      {ids.length === 0 && (
        <EmptyState
          icon={<Dumbbell size={30} />}
          title="Welche Übung zuerst?"
          text="Füge eine Übung hinzu und trag deinen ersten Satz ein."
        />
      )}

      <Button
        variant={ids.length ? 'secondary' : 'primary'}
        size="lg"
        full
        icon={<Plus size={21} strokeWidth={2.6} />}
        onClick={() => setPicker(true)}
        className="mt-4"
      >
        Übung hinzufügen
      </Button>

      <ExercisePicker
        open={picker}
        onClose={() => setPicker(false)}
        selectedIds={ids}
        onPick={(e) => {
          addPending(workout.id, e.id)
          setFocused(workout.id, e.id)
          setScrollTo(e.id)
        }}
      />
    </>
  )
}
