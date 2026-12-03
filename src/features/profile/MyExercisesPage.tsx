import { Dumbbell, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/Feedback'
import { ChipRow } from '../../components/ui/Segmented'
import { ConfirmSheet, Sheet } from '../../components/ui/Sheet'
import { Switch } from '../../components/ui/Switch'
import { deleteExercise, isExerciseUsed, setExerciseHidden, setExercisesHidden, updateExercise } from '../../data/actions'
import { useIndex } from '../../data/useIndex'
import { haptic } from '../../lib/haptics'
import { toast } from '../../lib/toast'
import { MUSCLE_GROUPS, type Exercise, type MuscleGroup } from '../../lib/types'
import { cn } from '../../lib/cn'
import { CreateExerciseForm } from '../workout/ExercisePicker'
import { normalize } from '../workout/helpers'

type Filter = 'Alle' | MuscleGroup

export default function MyExercisesPage() {
  const index = useIndex()
  const [filter, setFilter] = useState<Filter>('Alle')
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<Exercise | null>(null)

  const hidden = index.hidden
  const total = index.exercises.length
  const shown = index.exercises.filter((e) => !hidden.has(e.id)).length
  const groups = MUSCLE_GROUPS.filter((g) => filter === 'Alle' || g === filter)
    .map((group) => ({ group, items: index.exercises.filter((e) => e.muscle_group === group) }))
    .filter((g) => g.items.length > 0)

  const apply = (ok: boolean) => {
    if (!ok) toast.error('Profil wird noch geladen', 'Versuch es gleich noch einmal.')
  }

  return (
    <Page title="Übungen" backTo="/profil" subtitle="Blende aus, was du nicht trainierst – dann bleibt die Auswahl beim Training kurz.">
      <div className="mt-1 flex min-h-11 items-center justify-between gap-3 px-1">
        <p className="text-[15px] text-fg-2">
          <span className="font-semibold text-fg">{shown}</span> von {total} in der Auswahl
        </p>
        {hidden.size > 0 && (
          <button
            onClick={() => {
              haptic()
              apply(setExercisesHidden([...hidden], false))
            }}
            className="flex h-11 items-center px-1 text-[15px] font-semibold text-accent-fg"
          >
            Alle einblenden
          </button>
        )}
      </div>

      <ChipRow
        className="mt-2"
        options={(['Alle', ...MUSCLE_GROUPS] as Filter[]).map((g) => ({ value: g, label: g }))}
        value={filter}
        onChange={setFilter}
      />

      {groups.map(({ group, items }) => {
        const anyShown = items.some((e) => !hidden.has(e.id))
        return (
          <section key={group} className="mt-6">
            <div className="mb-1.5 flex items-center justify-between px-1">
              <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-fg-3">{group}</h2>
              <button
                onClick={() => {
                  haptic()
                  apply(setExercisesHidden(items.map((e) => e.id), anyShown))
                }}
                className="-my-2 flex h-11 items-center px-1 text-[14px] font-semibold text-fg-2 active:text-fg"
              >
                {anyShown ? 'Alle ausblenden' : 'Alle einblenden'}
              </button>
            </div>
            <div className="card overflow-hidden">
              {items.map((e, i) => (
                <ExerciseToggleRow
                  key={e.id}
                  exercise={e}
                  shown={!hidden.has(e.id)}
                  sessions={index.histories.get(e.id)?.sessions.length ?? 0}
                  first={i === 0}
                  onToggle={(show) => apply(setExerciseHidden(e.id, !show))}
                  onEdit={() => setEditing(e)}
                />
              ))}
            </div>
          </section>
        )
      })}

      {total === 0 && (
        <EmptyState icon={<Dumbbell size={30} />} title="Noch keine Übungen" text="Sobald deine Daten geladen sind, erscheinen sie hier." />
      )}

      <Button size="lg" full className="mt-7" icon={<Plus size={20} />} onClick={() => setCreating(true)}>
        Eigene Übung anlegen
      </Button>
      <p className="mt-3 px-1 text-center text-[13px] text-fg-3">
        Ausblenden ändert nichts an deinen bisherigen Trainings und Diagrammen.
      </p>

      <Sheet open={creating} onClose={() => setCreating(false)} title="Neue Übung">
        <CreateExerciseForm
          existing={index.exercises}
          hidden={hidden}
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

function ExerciseToggleRow({
  exercise,
  shown,
  sessions,
  first,
  onToggle,
  onEdit,
}: {
  exercise: Exercise
  shown: boolean
  sessions: number
  first: boolean
  onToggle: (show: boolean) => void
  onEdit: () => void
}) {
  const own = Boolean(exercise.owner_id)
  const meta = [own && 'Eigene', exercise.is_bodyweight && 'Körpergewicht', sessions > 0 && `${sessions}× trainiert`]
    .filter(Boolean)
    .join(' · ')
  return (
    <div className={cn('flex min-h-[60px] items-center gap-2 pl-4 pr-3', !first && 'border-t border-line')}>
      <button
        onClick={() => (own ? onEdit() : onToggle(!shown))}
        className="flex min-h-[60px] min-w-0 flex-1 flex-col justify-center py-2.5 text-left"
      >
        <span className={cn('block truncate text-[16px] font-semibold transition-colors', !shown && 'text-fg-3')}>
          {exercise.name}
        </span>
        {meta && <span className="block truncate text-[13px] text-fg-3">{meta}</span>}
      </button>
      {own && (
        <button
          onClick={onEdit}
          aria-label={`${exercise.name} bearbeiten`}
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-fg-3 active:bg-surface-2"
        >
          <Pencil size={18} />
        </button>
      )}
      <Switch checked={shown} onChange={onToggle} label={`${exercise.name} in der Übungsauswahl zeigen`} />
    </div>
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
