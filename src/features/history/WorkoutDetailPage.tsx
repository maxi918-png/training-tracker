import { CalendarDays, ChevronRight, SearchX, StickyNote, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { CardSkeleton, EmptyState } from '../../components/ui/Feedback'
import { ConfirmSheet, Sheet } from '../../components/ui/Sheet'
import { deleteWorkout, updateWorkout } from '../../data/actions'
import { useSession } from '../../data/session'
import { useData } from '../../data/store'
import { useIndex, useReady } from '../../data/useIndex'
import { isActiveWorkout } from '../../lib/analytics'
import { fmtDuration, fmtInt, fmtLongDate, fmtVolume, todayISO } from '../../lib/format'
import { WorkoutEditor } from '../workout/WorkoutEditor'
import { FeedShareRow } from '../feed/ShareRow'

// Leere, nachgetragene Trainings beim Verlassen der Seite wieder entfernen.
// (Verzögert, damit das doppelte Einhängen im React-StrictMode nichts löscht.)
const pendingCleanup = new Map<string, ReturnType<typeof setTimeout>>()

function useDiscardIfEmpty(workoutId: string | undefined) {
  useEffect(() => {
    if (!workoutId) return
    clearTimeout(pendingCleanup.get(workoutId))
    return () => {
      pendingCleanup.set(
        workoutId,
        setTimeout(() => {
          pendingCleanup.delete(workoutId)
          const { local } = useData.getState()
          const w = local.workouts[workoutId]
          if (!w || isActiveWorkout(w)) return
          const hasSets = Object.values(local.sets).some((s) => s.workout_id === workoutId)
          if (!hasSets) {
            deleteWorkout(workoutId)
            useSession.getState().clearWorkout(workoutId)
          }
        }, 400),
      )
    }
  }, [workoutId])
}

export default function WorkoutDetailPage() {
  const { workoutId } = useParams()
  const ready = useReady()
  const index = useIndex()
  const navigate = useNavigate()
  const location = useLocation()
  const workout = useData((s) => (workoutId ? s.local.workouts[workoutId] : undefined))
  const summary = workoutId ? index.workoutById.get(workoutId) : undefined
  const autoPick = Boolean((location.state as { autoPick?: boolean } | null)?.autoPick)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [dateSheet, setDateSheet] = useState(false)
  const [notes, setNotes] = useState(workout?.notes ?? '')

  useDiscardIfEmpty(workoutId)

  useEffect(() => {
    setNotes(workout?.notes ?? '')
  }, [workout?.notes])

  if (!ready) {
    return (
      <Page title="Training" backTo="/verlauf">
        <CardSkeleton lines={3} />
      </Page>
    )
  }

  if (!workout) {
    return (
      <Page title="Training" backTo="/verlauf">
        <EmptyState
          icon={<SearchX size={30} />}
          title="Training nicht gefunden"
          text="Vielleicht wurde es gelöscht."
          action={
            <Button full onClick={() => navigate('/verlauf', { replace: true })}>
              Zum Verlauf
            </Button>
          }
        />
      </Page>
    )
  }

  const active = isActiveWorkout(workout)
  const prs = index.prEvents.filter((e) => e.workoutId === workout.id).length
  const saveNotes = () => {
    const clean = notes.trim()
    if ((workout.notes ?? '') !== clean) updateWorkout(workout.id, { notes: clean || null })
  }

  return (
    <Page title={summary?.title ?? 'Training'} eyebrow={fmtLongDate(workout.date)} backTo="/verlauf">
      {active && (
        <Link to="/training" className="mb-4 flex items-center gap-3 rounded-[18px] bg-accent-soft px-4 py-3.5 text-accent-fg">
          <span className="flex-1 text-[15px] font-semibold">Dieses Training läuft gerade</span>
          <ChevronRight size={18} />
        </Link>
      )}

      <div className="mt-2 grid grid-cols-4 gap-2">
        <Tile label="Dauer" value={summary?.durationMin != null ? fmtDuration(summary.durationMin) : '–'} />
        <Tile label="Sätze" value={fmtInt(summary?.setCount ?? 0)} />
        <Tile label="Volumen" value={fmtVolume(summary?.volume ?? 0)} />
        <Tile label="Rekorde" value={fmtInt(prs)} />
      </div>

      {!active && (summary?.setCount ?? 0) > 0 && <FeedShareRow workoutId={workout.id} className="mt-3" />}

      <div className="mt-3 grid grid-cols-[auto_1fr] gap-2">
        <button
          onClick={() => setDateSheet(true)}
          className="flex h-12 items-center gap-2 rounded-[15px] bg-surface px-4 text-[15px] font-semibold ring-1 ring-line active:bg-surface-2"
        >
          <CalendarDays size={18} className="text-fg-3" />
          Datum ändern
        </button>
        <label className="flex min-h-12 items-start gap-2 rounded-[15px] bg-surface px-4 py-3 ring-1 ring-line focus-within:ring-2 focus-within:ring-accent-fg/50">
          <StickyNote size={18} className="mt-0.5 shrink-0 text-fg-3" />
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={saveNotes}
            rows={notes.includes('\n') || notes.length > 28 ? 3 : 1}
            maxLength={2000}
            placeholder="Notiz hinzufügen"
            className="min-w-0 flex-1 resize-none bg-transparent text-[15px] leading-snug outline-none"
            aria-label="Notiz zum Training"
          />
        </label>
      </div>

      <div className="mt-6">
        <WorkoutEditor workout={workout} live={active} openPicker={autoPick && (summary?.setCount ?? 0) === 0} />
      </div>

      <Button variant="danger" full className="mt-8" icon={<Trash2 size={18} />} onClick={() => setConfirmDelete(true)}>
        Training löschen
      </Button>

      <ConfirmSheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Training löschen?"
        message={`Das Training vom ${fmtLongDate(workout.date)} mit ${summary?.setCount ?? 0} Sätzen wird endgültig gelöscht.`}
        confirmLabel="Löschen"
        destructive
        onConfirm={() => {
          deleteWorkout(workout.id)
          useSession.getState().clearWorkout(workout.id)
          navigate('/verlauf', { replace: true })
        }}
      />

      <Sheet
        open={dateSheet}
        onClose={() => setDateSheet(false)}
        title="Datum ändern"
        footer={
          <Button size="lg" full onClick={() => setDateSheet(false)}>
            Fertig
          </Button>
        }
      >
        <input
          type="date"
          value={workout.date}
          max={todayISO()}
          onChange={(e) => e.target.value && updateWorkout(workout.id, { date: e.target.value })}
          className="mt-3 h-14 w-full rounded-[16px] bg-surface-2 px-4 text-[17px] font-semibold outline-none"
          aria-label="Datum"
        />
      </Sheet>
    </Page>
  )
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-[16px] bg-surface px-2.5 py-2.5 ring-1 ring-line">
      <p className="truncate text-[11px] font-semibold uppercase tracking-[0.05em] text-fg-3">{label}</p>
      <p className="font-display mt-0.5 truncate text-[17px] font-semibold tracking-tight">{value}</p>
    </div>
  )
}
