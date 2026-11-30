import { Copy, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { NumberStepper } from '../../components/ui/NumberStepper'
import { Sheet } from '../../components/ui/Sheet'
import { deleteSet, duplicateSet, updateSet } from '../../data/actions'
import { haptic } from '../../lib/haptics'
import { toast } from '../../lib/toast'
import type { Exercise, WorkoutSet } from '../../lib/types'
import { RpePicker } from './RpePicker'

interface Props {
  set: WorkoutSet | null
  index: number
  exercise: Exercise | undefined
  onClose: () => void
}

/** Satz bearbeiten, duplizieren oder löschen */
export function SetEditSheet({ set, index, exercise, onClose }: Props) {
  const [weight, setWeight] = useState(0)
  const [reps, setReps] = useState(0)
  const [rpe, setRpe] = useState<number | null>(null)

  useEffect(() => {
    if (!set) return
    setWeight(set.weight_kg)
    setReps(set.reps)
    setRpe(set.rpe)
  }, [set])

  const save = () => {
    if (!set) return
    if (reps < 1) return toast.error('Mindestens eine Wiederholung')
    updateSet(set.id, { weight_kg: weight, reps, rpe })
    haptic()
    onClose()
  }

  return (
    <Sheet
      open={Boolean(set)}
      onClose={onClose}
      title={`Satz ${index} bearbeiten`}
      description={exercise?.name}
      footer={
        <div className="grid gap-2.5">
          <Button size="lg" full onClick={save}>
            Änderungen speichern
          </Button>
          <div className="grid grid-cols-2 gap-2.5">
            <Button
              variant="secondary"
              icon={<Copy size={18} />}
              onClick={() => {
                if (set) {
                  duplicateSet(set.id)
                  haptic()
                  toast.success('Satz dupliziert')
                }
                onClose()
              }}
            >
              Duplizieren
            </Button>
            <Button
              variant="danger"
              icon={<Trash2 size={18} />}
              onClick={() => {
                if (set) {
                  deleteSet(set.id)
                  haptic()
                }
                onClose()
              }}
            >
              Löschen
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-3 pt-3">
        <NumberStepper
          id="edit-weight"
          label={exercise?.is_bodyweight ? 'Zusatzgewicht' : 'Gewicht'}
          unit="kg"
          value={weight}
          onChange={setWeight}
          step={2.5}
          decimal
        />
        <NumberStepper id="edit-reps" label="Wiederholungen" value={reps} onChange={setReps} step={1} min={1} />
        <RpePicker value={rpe} onChange={setRpe} />
      </div>
    </Sheet>
  )
}
