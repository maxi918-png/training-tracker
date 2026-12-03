import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronDown, ChartLine, Ellipsis, History, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button, IconButton } from '../../components/ui/Button'
import { NumberStepper } from '../../components/ui/NumberStepper'
import { ConfirmSheet, Sheet } from '../../components/ui/Sheet'
import { addSet, removeExerciseFromWorkout } from '../../data/actions'
import { useSession } from '../../data/session'
import { useData } from '../../data/store'
import { getIndex, useIndex } from '../../data/useIndex'
import { e1rm, PR_LABEL } from '../../lib/analytics'
import { fmtE1RM, fmtNum, fmtShortDate } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { toast } from '../../lib/toast'
import { DEFAULT_REST_SECONDS, type Workout, type WorkoutSet } from '../../lib/types'
import { cn } from '../../lib/cn'
import { prefillFor, previousSession } from './helpers'
import { RpePicker } from './RpePicker'
import { SetEditSheet } from './SetEditSheet'
import { SetRow, weightLabel } from './SetRow'

interface Props {
  workout: Workout
  exerciseId: string
  sets: WorkoutSet[]
  expanded: boolean
  onToggle: () => void
  live: boolean
  onRemoved: () => void
}

export function ExerciseCard({ workout, exerciseId, sets, expanded, onToggle, live, onRemoved }: Props) {
  const index = useIndex()
  const exercise = useData((s) => s.local.exercises[exerciseId])
  const restSeconds = useData((s) => s.local.profile?.rest_seconds ?? DEFAULT_REST_SECONDS)
  const startRest = useSession((s) => s.startRest)
  const navigate = useNavigate()

  const previous = useMemo(() => previousSession(index, exerciseId, workout), [index, exerciseId, workout])
  const initial = prefillFor(exercise, sets, previous)
  const [weight, setWeight] = useState(initial.weight)
  const [reps, setReps] = useState(initial.reps)
  const [rpe, setRpe] = useState<number | null>(null)
  const [justAdded, setJustAdded] = useState<string | null>(null)
  const [editing, setEditing] = useState<{ set: WorkoutSet; index: number } | null>(null)
  const [menu, setMenu] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const saveRef = useRef<HTMLDivElement>(null)

  // Nach jedem neuen Satz: Werte des letzten Satzes übernehmen
  const lastId = sets[sets.length - 1]?.id
  useEffect(() => {
    const p = prefillFor(exercise, sets, previous)
    setWeight(p.weight)
    setReps(p.reps)
  }, [lastId, previous?.workoutId])

  const save = () => {
    if (reps < 1) return toast.error('Mindestens eine Wiederholung', 'Trag ein, wie oft du das Gewicht bewegt hast.')
    const row = addSet({ workoutId: workout.id, exerciseId, weight, reps, rpe })
    setJustAdded(row.id)
    setRpe(null)
    const pr = getIndex(useData.getState().local).prSets.get(row.id)
    if (pr && exercise) {
      haptic('success')
      const detail =
        pr === 'e1rm'
          ? `${exercise.name} · geschätztes 1RM ${fmtE1RM(e1rm(row.weight_kg, row.reps))}`
          : `${exercise.name} · ${weightLabel(row.weight_kg, exercise.is_bodyweight)} × ${row.reps}`
      toast.record(`Neuer ${PR_LABEL[pr]}!`, detail)
    } else {
      haptic()
    }
    if (live && restSeconds > 0) startRest(restSeconds)
    // Speichern-Button über Pausen-Timer und Tab-Leiste sichtbar halten
    setTimeout(() => saveRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 380)
  }

  const top = sets.reduce<WorkoutSet | null>((b, s) => (!b || s.weight_kg > b.weight_kg || (s.weight_kg === b.weight_kg && s.reps > b.reps) ? s : b), null)
  const bodyweight = exercise?.is_bodyweight

  return (
    <motion.section
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 420, damping: 38 }}
      className={cn('card overflow-hidden', expanded && 'ring-1 ring-accent-fg/25')}
    >
      {/* Kopf */}
      <div className="flex items-center gap-1 pr-2">
        <button
          onClick={() => {
            haptic()
            onToggle()
          }}
          aria-expanded={expanded}
          className="flex min-h-[68px] min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left"
        >
          <span
            className={cn(
              'flex size-10 shrink-0 items-center justify-center rounded-[13px] transition-colors',
              sets.length ? 'bg-accent text-accent-ink' : 'bg-surface-2 text-fg-3',
            )}
          >
            {sets.length ? (
              <span className="font-display text-[16px] font-bold">{sets.length}</span>
            ) : (
              <Check size={18} strokeWidth={2.6} className="opacity-50" />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[17px] font-semibold tracking-tight">{exercise?.name ?? 'Übung'}</span>
            <span className="block truncate text-[13px] text-fg-2">
              {sets.length
                ? `${sets.length} ${sets.length === 1 ? 'Satz' : 'Sätze'} · bester ${weightLabel(top!.weight_kg, bodyweight)} × ${top!.reps}`
                : (exercise?.muscle_group ?? '')}
            </span>
          </span>
          <ChevronDown size={20} className={cn('shrink-0 text-fg-3 transition-transform duration-300', expanded && 'rotate-180')} />
        </button>
        <IconButton label="Weitere Aktionen" onClick={() => setMenu(true)}>
          <Ellipsis size={20} />
        </IconButton>
      </div>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4">
              {/* Letztes Mal */}
              {previous ? (
                <div className="mb-3 flex items-start gap-2.5 rounded-[16px] bg-surface-2/70 px-3.5 py-3">
                  <History size={17} className="mt-0.5 shrink-0 text-fg-3" />
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-fg-3">
                      Letztes Mal · {fmtShortDate(previous.date)}
                    </p>
                    <p className="font-display mt-0.5 text-[15px] font-medium leading-relaxed text-fg">
                      {previous.sets.map((s, i) => (
                        <span key={s.id}>
                          {i > 0 && <span className="text-fg-3"> · </span>}
                          {bodyweight && s.weight_kg === 0 ? 'KG' : fmtNum(s.weight_kg)} × {s.reps}
                        </span>
                      ))}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="mb-3 rounded-[16px] bg-surface-2/70 px-3.5 py-3 text-[14px] text-fg-2">
                  Erstes Mal bei dieser Übung – viel Erfolg! 💪
                </p>
              )}

              {/* Sätze */}
              {sets.length > 0 && (
                <div className="mb-4 flex flex-col gap-1.5">
                  <AnimatePresence initial={false}>
                    {sets.map((s, i) => (
                      <SetRow
                        key={s.id}
                        set={s}
                        index={i + 1}
                        pr={index.prSets.get(s.id)}
                        bodyweight={bodyweight}
                        justAdded={s.id === justAdded}
                        onClick={() => setEditing({ set: s, index: i + 1 })}
                      />
                    ))}
                  </AnimatePresence>
                </div>
              )}

              {/* Eingabe */}
              <div className="flex flex-col gap-3">
                <NumberStepper
                  id={`w-${exerciseId}`}
                  label={bodyweight ? 'Zusatzgewicht' : 'Gewicht'}
                  unit="kg"
                  value={weight}
                  onChange={setWeight}
                  step={2.5}
                  decimal
                />
                <NumberStepper id={`r-${exerciseId}`} label="Wiederholungen" value={reps} onChange={setReps} step={1} min={1} />
                <RpePicker value={rpe} onChange={setRpe} />
                <div ref={saveRef} className="scroll-mb-[calc(env(safe-area-inset-bottom)+150px)]">
                  <Button size="lg" full onClick={save} icon={<Check size={22} strokeWidth={2.8} />}>
                    Satz {sets.length + 1} speichern
                  </Button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <SetEditSheet set={editing?.set ?? null} index={editing?.index ?? 0} exercise={exercise} onClose={() => setEditing(null)} />

      <Sheet open={menu} onClose={() => setMenu(false)} title={exercise?.name}>
        <div className="grid gap-2 pt-2">
          <Button
            variant="secondary"
            full
            icon={<ChartLine size={19} />}
            onClick={() => {
              setMenu(false)
              navigate(`/fortschritt/${exerciseId}`)
            }}
          >
            Fortschritt ansehen
          </Button>
          <Button
            variant="danger"
            full
            icon={<Trash2 size={19} />}
            onClick={() => {
              setMenu(false)
              if (sets.length) setConfirmRemove(true)
              else onRemoved()
            }}
          >
            Aus dem Training entfernen
          </Button>
        </div>
      </Sheet>

      <ConfirmSheet
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        title="Übung entfernen?"
        message={`Die ${sets.length} ${sets.length === 1 ? 'Satz' : 'Sätze'} von „${exercise?.name}“ in diesem Training werden gelöscht.`}
        confirmLabel="Entfernen"
        destructive
        onConfirm={() => {
          removeExerciseFromWorkout(workout.id, exerciseId)
          onRemoved()
        }}
      />
    </motion.section>
  )
}
