import { motion } from 'motion/react'
import { Check, ChevronRight, EyeOff, Plus, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '../../components/ui/Button'
import { ChipRow } from '../../components/ui/Segmented'
import { Sheet } from '../../components/ui/Sheet'
import { createExercise, setExerciseHidden } from '../../data/actions'
import { useIndex } from '../../data/useIndex'
import { fmtRelativeDay } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { toast } from '../../lib/toast'
import { MUSCLE_GROUPS, type Exercise, type MuscleGroup } from '../../lib/types'
import { cn } from '../../lib/cn'
import { matchesQuery, normalize } from './helpers'

interface Props {
  open: boolean
  onClose: () => void
  onPick: (exercise: Exercise) => void
  /** bereits im Training enthaltene Übungen */
  selectedIds?: string[]
}

type Filter = 'Alle' | MuscleGroup

export function ExercisePicker({ open, onClose, onPick, selectedIds = [] }: Props) {
  const index = useIndex()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('Alle')
  const [creating, setCreating] = useState(false)

  const close = () => {
    onClose()
    setTimeout(() => {
      setQuery('')
      setFilter('Alle')
      setCreating(false)
    }, 250)
  }

  const pick = (e: Exercise) => {
    haptic()
    onPick(e)
    close()
  }

  // Ausgeblendete Übungen nur zeigen, wenn sie schon in diesem Training sind
  const selectedKey = selectedIds.join(',')
  const isVisible = (e: Exercise) => !index.hidden.has(e.id) || selectedIds.includes(e.id)
  const inFilter = (e: Exercise) => filter === 'Alle' || e.muscle_group === filter

  const filtered = useMemo(
    () => index.exercises.filter((e) => isVisible(e) && inFilter(e) && matchesQuery(e, query)),
    [index.exercises, index.hidden, selectedKey, filter, query],
  )

  // Bei der Suche auch Ausgeblendetes anbieten – Antippen blendet die Übung wieder ein
  const hiddenMatches = useMemo(
    () => (query.trim() ? index.exercises.filter((e) => !isVisible(e) && inFilter(e) && matchesQuery(e, query)) : []),
    [index.exercises, index.hidden, selectedKey, filter, query],
  )

  const recent = useMemo(
    () =>
      index.recentExerciseIds
        .map((id) => index.histories.get(id)?.exercise)
        .filter((e): e is Exercise => Boolean(e) && isVisible(e!) && inFilter(e!))
        .slice(0, 5),
    [index, selectedKey, filter],
  )

  const unhideAndPick = (e: Exercise) => {
    setExerciseHidden(e.id, false)
    toast.info('Wieder eingeblendet', e.name)
    pick(e)
  }

  const exact = filtered.some((e) => normalize(e.name) === normalize(query))
  const showRecent = !query && recent.length > 0

  return (
    <Sheet open={open} onClose={close} title={creating ? 'Eigene Übung' : 'Übung hinzufügen'} tall>
      {creating ? (
        <CreateExerciseForm
          initialName={query}
          initialGroup={filter === 'Alle' ? undefined : filter}
          onCancel={() => setCreating(false)}
          onCreated={pick}
          existing={index.exercises}
          hidden={index.hidden}
        />
      ) : (
        <>
          <div className="sticky top-0 z-10 -mx-5 bg-surface px-5 pb-3">
            <div className="flex h-12 items-center gap-2.5 rounded-[14px] bg-surface-2 px-3.5">
              <Search size={19} className="text-fg-3" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Übung suchen"
                className="h-full min-w-0 flex-1 bg-transparent text-[17px] outline-none"
                enterKeyHint="search"
                autoCorrect="off"
                aria-label="Übung suchen"
              />
              {query && (
                <button onClick={() => setQuery('')} aria-label="Suche leeren" className="-mr-1.5 flex size-9 items-center justify-center text-fg-3">
                  <X size={18} />
                </button>
              )}
            </div>
            <ChipRow
              className="mt-3"
              options={(['Alle', ...MUSCLE_GROUPS] as Filter[]).map((g) => ({ value: g, label: g }))}
              value={filter}
              onChange={setFilter}
            />
          </div>

          {showRecent && (
            <section className="mb-4">
              <h3 className="mb-1.5 px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-fg-3">
                Zuletzt genutzt
              </h3>
              <ul>
                {recent.map((e) => (
                  <ExerciseRow
                    key={e.id}
                    exercise={e}
                    selected={selectedIds.includes(e.id)}
                    meta={`Zuletzt ${fmtRelativeDay(index.histories.get(e.id)!.lastDate)}`}
                    onClick={() => pick(e)}
                  />
                ))}
              </ul>
            </section>
          )}

          <section>
            {!query && (
              <h3 className="mb-1.5 px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-fg-3">
                {filter === 'Alle' ? 'Alle Übungen' : filter}
              </h3>
            )}
            <ul>
              {filtered.map((e) => (
                <ExerciseRow key={e.id} exercise={e} selected={selectedIds.includes(e.id)} onClick={() => pick(e)} />
              ))}
            </ul>
            {filtered.length === 0 && hiddenMatches.length === 0 && (
              <p className="px-1 py-6 text-center text-[15px] text-fg-2">Keine passende Übung gefunden.</p>
            )}
          </section>

          {hiddenMatches.length > 0 && (
            <section className="mt-4">
              <h3 className="mb-1.5 px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-fg-3">Ausgeblendet</h3>
              <ul>
                {hiddenMatches.map((e) => (
                  <ExerciseRow
                    key={e.id}
                    exercise={e}
                    selected={false}
                    muted
                    meta="Ausgeblendet · antippen zum Einblenden"
                    onClick={() => unhideAndPick(e)}
                  />
                ))}
              </ul>
            </section>
          )}

          <div className="mt-3 pb-2">
            <Button variant="secondary" full icon={<Plus size={19} />} onClick={() => setCreating(true)}>
              {query && !exact ? `„${query.trim()}“ als eigene Übung anlegen` : 'Eigene Übung anlegen'}
            </Button>
            <button
              onClick={() => {
                close()
                navigate('/profil/uebungen')
              }}
              className="mx-auto mt-1 flex h-11 items-center gap-1.5 px-3 text-[15px] font-semibold text-fg-2 active:text-fg"
            >
              <EyeOff size={17} />
              Übungen ein- und ausblenden
            </button>
          </div>
        </>
      )}
    </Sheet>
  )
}

function ExerciseRow({
  exercise,
  selected,
  meta,
  muted,
  onClick,
}: {
  exercise: Exercise
  selected: boolean
  meta?: string
  muted?: boolean
  onClick: () => void
}) {
  return (
    <li>
      <motion.button
        whileTap={{ scale: 0.985 }}
        onClick={onClick}
        className="flex min-h-[56px] w-full items-center gap-3 rounded-[14px] px-2 py-2 text-left active:bg-surface-2"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-surface-2 text-[13px] font-bold text-fg-2">
          {exercise.name.slice(0, 2)}
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn('block truncate text-[16px] font-semibold', muted && 'text-fg-2')}>{exercise.name}</span>
          <span className="block truncate text-[13px] text-fg-3">
            {meta ?? exercise.muscle_group}
            {!muted && exercise.owner_id && ' · Eigene'}
            {!muted && exercise.is_bodyweight && ' · Körpergewicht'}
          </span>
        </span>
        {selected ? (
          <Check size={20} className="text-accent-fg" strokeWidth={2.6} />
        ) : (
          <ChevronRight size={18} className="text-fg-3" />
        )}
      </motion.button>
    </li>
  )
}

export function CreateExerciseForm({
  initialName = '',
  initialGroup,
  onCancel,
  onCreated,
  existing,
  hidden,
  submitLabel = 'Anlegen und hinzufügen',
}: {
  initialName?: string
  initialGroup?: MuscleGroup
  onCancel: () => void
  onCreated: (e: Exercise) => void
  existing: Exercise[]
  /** ausgeblendete Übungen – für einen hilfreicheren Hinweis bei Namensgleichheit */
  hidden?: Set<string>
  submitLabel?: string
}) {
  const [name, setName] = useState(initialName.trim())
  const [group, setGroup] = useState<MuscleGroup | undefined>(initialGroup)
  const [bodyweight, setBodyweight] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = () => {
    const clean = name.trim().replace(/\s+/g, ' ')
    if (!clean) return setError('Bitte gib einen Namen ein.')
    if (!group) return setError('Bitte wähle eine Muskelgruppe.')
    const twin = existing.find((e) => normalize(e.name) === normalize(clean))
    if (twin && hidden?.has(twin.id))
      return setError('Diese Übung gibt es schon, sie ist nur ausgeblendet. Such sie oben in der Liste – Antippen blendet sie wieder ein.')
    if (twin) return setError('Diese Übung gibt es schon.')
    onCreated(createExercise({ name: clean, muscle_group: group, is_bodyweight: bodyweight }))
  }

  return (
    <div className="flex flex-col gap-5 pt-2">
      <div>
        <label htmlFor="ex-name" className="mb-1.5 block px-1 text-[13px] font-medium text-fg-2">
          Name
        </label>
        <input
          id="ex-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          placeholder="z. B. Schrägbank Kurzhantel"
          className="h-14 w-full rounded-[16px] bg-surface-2 px-4 text-[17px] outline-none focus:ring-2 focus:ring-accent-fg/60"
        />
      </div>
      <div>
        <p className="mb-2 px-1 text-[13px] font-medium text-fg-2">Muskelgruppe</p>
        <div className="flex flex-wrap gap-2">
          {MUSCLE_GROUPS.map((g) => (
            <button
              key={g}
              onClick={() => setGroup(g)}
              aria-pressed={group === g}
              className={cn(
                'h-11 rounded-full px-4 text-[15px] font-semibold transition-colors',
                group === g ? 'bg-fg text-bg' : 'bg-surface-2 text-fg-2',
              )}
            >
              {g}
            </button>
          ))}
        </div>
      </div>
      <button
        onClick={() => setBodyweight((b) => !b)}
        role="switch"
        aria-checked={bodyweight}
        className="flex items-center gap-3 rounded-[16px] bg-surface-2 px-4 py-3.5 text-left"
      >
        <span className="flex-1">
          <span className="block text-[16px] font-semibold">Körpergewichtsübung</span>
          <span className="block text-[13px] text-fg-2">Gewicht zählt als Zusatzgewicht (z. B. Klimmzüge)</span>
        </span>
        <span className={cn('relative h-[31px] w-[51px] rounded-full transition-colors', bodyweight ? 'bg-accent' : 'bg-surface-3')}>
          <motion.span
            layout
            transition={{ type: 'spring', stiffness: 600, damping: 35 }}
            className={cn('absolute top-[2px] size-[27px] rounded-full bg-white shadow', bodyweight ? 'right-[2px]' : 'left-[2px]')}
          />
        </span>
      </button>
      {error && <p className="px-1 text-[14px] text-danger">{error}</p>}
      <div className="grid grid-cols-[auto_1fr] gap-2.5">
        <Button variant="ghost" onClick={onCancel}>
          Zurück
        </Button>
        <Button onClick={submit}>{submitLabel}</Button>
      </div>
    </div>
  )
}
