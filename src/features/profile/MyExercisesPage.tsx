import { motion } from 'motion/react'
import { Dumbbell, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/Feedback'
import { ConfirmSheet, Sheet } from '../../components/ui/Sheet'
import { deleteExercise, isExerciseUsed, updateExercise } from '../../data/actions'
import { useIndex } from '../../data/useIndex'
import { toast } from '../../lib/toast'
import { MUSCLE_GROUPS, type Exercise, type MuscleGroup } from '../../lib/types'
import { cn } from '../../lib/cn'
import { CreateExerciseForm } from '../workout/ExercisePicker'
import { normalize } from '../workout/helpers'

export default function MyExercisesPage() {
  const index = useIndex()
  const own = index.exercises.filter((e) => e.owner_id)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<Exercise | null>(null)

  return (
    <Page
      title="Eigene Übungen"
      backTo="/profil"
      subtitle="Ergänze Übungen, die in der Standardliste fehlen."
    >
      {own.length === 0 ? (
        <EmptyState
          icon={<Dumbbell size={30} />}
          title="Noch keine eigenen Übungen"
          text="Leg eine an – sie erscheint dann in der Übungsauswahl beim Training."
        />
      ) : (
        <div className="card mt-3 overflow-hidden">
          {own.map((e, i) => (
            <motion.button
              key={e.id}
              whileTap={{ scale: 0.99 }}
              onClick={() => setEditing(e)}
              className={cn('flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2', i > 0 && 'border-t border-line')}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16px] font-semibold">{e.name}</span>
                <span className="block text-[13px] text-fg-3">
                  {e.muscle_group}
                  {e.is_bodyweight && ' · Körpergewicht'}
                  {index.histories.get(e.id) && ` · ${index.histories.get(e.id)!.sessions.length}× trainiert`}
                </span>
              </span>
              <span className="text-[14px] font-semibold text-accent-fg">Bearbeiten</span>
            </motion.button>
          ))}
        </div>
      )}

      <Button size="lg" full className="mt-5" icon={<Plus size={20} />} onClick={() => setCreating(true)}>
        Neue Übung
      </Button>

      <Sheet open={creating} onClose={() => setCreating(false)} title="Neue Übung">
        <CreateExerciseForm
          existing={index.exercises}
          onCancel={() => setCreating(false)}
          submitLabel="Anlegen"
          onCreated={(e) => {
            setCreating(false)
            toast.success('Übung angelegt', e.name)
          }}
        />
      </Sheet>

      <EditExerciseSheet exercise={editing} onClose={() => setEditing(null)} all={index.exercises} />
    </Page>
  )
}

function EditExerciseSheet({ exercise, onClose, all }: { exercise: Exercise | null; onClose: () => void; all: Exercise[] }) {
  const [name, setName] = useState('')
  const [group, setGroup] = useState<MuscleGroup>('Sonstiges')
  const [bodyweight, setBodyweight] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [loadedId, setLoadedId] = useState<string | null>(null)

  if (exercise && loadedId !== exercise.id) {
    setLoadedId(exercise.id)
    setName(exercise.name)
    setGroup(exercise.muscle_group)
    setBodyweight(exercise.is_bodyweight)
  }

  const save = () => {
    if (!exercise) return
    const clean = name.trim().replace(/\s+/g, ' ')
    if (!clean) return toast.error('Bitte gib einen Namen ein.')
    if (all.some((e) => e.id !== exercise.id && normalize(e.name) === normalize(clean))) return toast.error('Diese Übung gibt es schon.')
    updateExercise(exercise.id, { name: clean, muscle_group: group, is_bodyweight: bodyweight })
    onClose()
  }

  const tryDelete = () => {
    if (!exercise) return
    if (isExerciseUsed(exercise.id)) {
      toast.error('Übung wird noch verwendet', 'Sie kommt in deinen Trainings vor. Lösch zuerst diese Sätze oder benenne die Übung nur um.')
      return
    }
    setConfirm(true)
  }

  return (
    <>
      <Sheet
        open={Boolean(exercise)}
        onClose={onClose}
        title="Übung bearbeiten"
        footer={
          <div className="grid grid-cols-[auto_1fr] gap-2.5">
            <Button variant="danger" icon={<Trash2 size={18} />} onClick={tryDelete} aria-label="Übung löschen" />
            <Button size="md" full onClick={save}>
              Speichern
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-5 pt-3">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            aria-label="Name"
            className="h-14 w-full rounded-[16px] bg-surface-2 px-4 text-[17px] outline-none focus:ring-2 focus:ring-accent-fg/60"
          />
          <div className="flex flex-wrap gap-2">
            {MUSCLE_GROUPS.map((g) => (
              <button
                key={g}
                onClick={() => setGroup(g)}
                aria-pressed={group === g}
                className={cn('h-11 rounded-full px-4 text-[15px] font-semibold', group === g ? 'bg-fg text-bg' : 'bg-surface-2 text-fg-2')}
              >
                {g}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-3 rounded-[16px] bg-surface-2 px-4 py-3.5">
            <span className="flex-1 text-[16px] font-semibold">Körpergewichtsübung</span>
            <input type="checkbox" checked={bodyweight} onChange={(e) => setBodyweight(e.target.checked)} className="size-6 accent-[var(--accent-fg)]" />
          </label>
        </div>
      </Sheet>
      <ConfirmSheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Übung löschen?"
        message={`„${exercise?.name}“ wird endgültig gelöscht.`}
        confirmLabel="Löschen"
        destructive
        onConfirm={() => {
          if (exercise) deleteExercise(exercise.id)
          onClose()
        }}
      />
    </>
  )
}
