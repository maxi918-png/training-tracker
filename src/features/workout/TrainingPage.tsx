import { motion } from 'motion/react'
import { CalendarPlus, ChevronRight, Ellipsis, Flag, Footprints, Play, Repeat, Timer, Trash2, Trophy } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Page } from '../../components/layout/Page'
import { Button, IconButton } from '../../components/ui/Button'
import { CardSkeleton, SectionTitle } from '../../components/ui/Feedback'
import { ConfirmSheet, Sheet } from '../../components/ui/Sheet'
import { deleteWorkout, finishWorkout, startWorkout } from '../../data/actions'
import { openRunSheet } from '../../data/runSheet'
import { useSession } from '../../data/session'
import { useData } from '../../data/store'
import { useIndex, useReady } from '../../data/useIndex'
import type { WorkoutSummary } from '../../lib/analytics'
import { fmtClock, fmtDuration, fmtInt, fmtLongDate, fmtNum, fmtRelativeDay, fmtVolume, todayISO } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { WorkoutEditor } from './WorkoutEditor'
import { FeedShareRow } from '../feed/ShareRow'

export default function TrainingPage() {
  const ready = useReady()
  const { activeWorkout } = useIndex()
  const location = useLocation()
  const navigate = useNavigate()
  const [summaryId, setSummaryId] = useState<string | null>(null)
  const autoPick = Boolean((location.state as { autoPick?: boolean } | null)?.autoPick)

  // Den Hinweis aus dem Navigationszustand nur einmal verwenden
  useEffect(() => {
    if (autoPick) navigate('.', { replace: true, state: null })
  }, [autoPick, navigate])

  if (!ready) {
    return (
      <Page title="Training">
        <CardSkeleton lines={3} />
      </Page>
    )
  }

  return (
    <>
      {activeWorkout ? (
        <LiveWorkout key={activeWorkout.id} workoutId={activeWorkout.id} autoPick={autoPick} onFinished={setSummaryId} />
      ) : (
        <StartScreen />
      )}
      <SummarySheet workoutId={summaryId} onClose={() => setSummaryId(null)} />
    </>
  )
}

/* ------------------------------------------------------------------ */

function LiveWorkout({ workoutId, autoPick, onFinished }: { workoutId: string; autoPick: boolean; onFinished: (id: string) => void }) {
  const workout = useData((s) => s.local.workouts[workoutId])
  const summary = useIndex().workoutById.get(workoutId)
  const clearWorkout = useSession((s) => s.clearWorkout)
  const [menu, setMenu] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [confirmFinish, setConfirmFinish] = useState(false)
  const now = useTicker()

  if (!workout) return null
  const elapsed = workout.started_at ? (now - new Date(workout.started_at).getTime()) / 1000 : 0
  const setCount = summary?.setCount ?? 0

  const finish = () => {
    if (setCount === 0) return setConfirmDiscard(true)
    setConfirmFinish(true)
  }

  return (
    <Page
      title="Training"
      eyebrow={fmtLongDate(workout.date)}
      actions={
        <>
          <IconButton label="Mehr" onClick={() => setMenu(true)}>
            <Ellipsis size={22} />
          </IconButton>
          <Button size="sm" onClick={finish} className="ml-1 px-4" icon={<Flag size={17} strokeWidth={2.5} />}>
            Beenden
          </Button>
        </>
      }
    >
      <div className="mb-5 mt-2 grid grid-cols-3 gap-2">
        <Stat icon={<Timer size={15} />} label="Dauer" value={fmtClock(elapsed)} accent />
        <Stat label="Sätze" value={fmtInt(setCount)} />
        <Stat label="Volumen" value={fmtVolume(summary?.volume ?? 0)} />
      </div>

      <WorkoutEditor workout={workout} live openPicker={autoPick} />

      <Sheet open={menu} onClose={() => setMenu(false)} title="Training">
        <div className="grid gap-2 pt-2">
          <Button
            variant="danger"
            full
            icon={<Trash2 size={19} />}
            onClick={() => {
              setMenu(false)
              setConfirmDiscard(true)
            }}
          >
            Training verwerfen
          </Button>
        </div>
      </Sheet>

      <ConfirmSheet
        open={confirmFinish}
        onClose={() => setConfirmFinish(false)}
        title="Training beenden?"
        message={`${setCount} ${setCount === 1 ? 'Satz' : 'Sätze'} in ${fmtClock(elapsed)}. Du kannst das Training später im Verlauf noch bearbeiten.`}
        confirmLabel="Training beenden"
        onConfirm={() => {
          finishWorkout(workoutId)
          clearWorkout(workoutId)
          haptic('success')
          onFinished(workoutId)
        }}
      />

      <ConfirmSheet
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        title={setCount ? 'Training verwerfen?' : 'Leeres Training beenden?'}
        message={
          setCount > 1
            ? `Alle ${setCount} Sätze dieses Trainings werden gelöscht.`
            : setCount === 1
              ? 'Der eingetragene Satz wird gelöscht.'
              : 'Du hast noch keinen Satz eingetragen. Das Training wird nicht gespeichert.'
        }
        confirmLabel={setCount ? 'Verwerfen' : 'Beenden'}
        destructive={setCount > 0}
        onConfirm={() => {
          deleteWorkout(workoutId)
          clearWorkout(workoutId)
        }}
      />
    </Page>
  )
}

function useTicker() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  return now
}

function Stat({ label, value, icon, accent }: { label: string; value: string; icon?: ReactNode; accent?: boolean }) {
  return (
    <div className="rounded-[18px] bg-surface px-3 py-3 ring-1 ring-line">
      <p className="flex items-center gap-1 text-[12px] font-semibold uppercase tracking-[0.05em] text-fg-3">
        {icon}
        {label}
      </p>
      <p className={`font-display mt-0.5 truncate text-[21px] font-semibold tracking-tight ${accent ? 'text-accent-fg' : ''}`}>
        {value}
      </p>
    </div>
  )
}

/* ------------------------------------------------------------------ */

function StartScreen() {
  const navigate = useNavigate()
  const index = useIndex()
  const addPending = useSession((s) => s.addPending)
  const setFocused = useSession((s) => s.setFocused)
  const [backfill, setBackfill] = useState(false)
  const [date, setDate] = useState(todayISO())

  const start = () => {
    haptic()
    startWorkout()
    navigate('/training', { replace: true, state: { autoPick: true } })
  }

  const repeat = (w: WorkoutSummary) => {
    haptic()
    const row = startWorkout()
    for (const b of w.blocks) addPending(row.id, b.exerciseId)
    setFocused(row.id, w.blocks[0]?.exerciseId)
  }

  const recent = index.workouts.slice(0, 3)

  return (
    <Page title="Training">
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="relative mt-2 overflow-hidden rounded-[28px] bg-[#0f1206] p-6 text-white shadow-float ring-1 ring-white/5"
      >
        <div aria-hidden className="absolute -right-16 -top-20 size-64 rounded-full bg-accent/30 blur-[70px]" />
        <div aria-hidden className="absolute -bottom-24 -left-10 size-56 rounded-full bg-accent/10 blur-[60px]" />
        <p className="relative text-[14px] font-semibold uppercase tracking-[0.08em] text-accent">Bereit?</p>
        <h2 className="relative mt-1 text-[28px] font-bold leading-tight tracking-tight">Zeit für ein starkes Training.</h2>
        <p className="relative mt-2 text-[15px] text-white/60">Starte jetzt und trag deine Sätze in Sekunden ein.</p>
        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={start}
          className="relative mt-6 flex h-16 w-full items-center justify-center gap-2.5 rounded-[20px] bg-accent text-[18px] font-bold text-accent-ink shadow-[0_12px_36px_-12px_rgb(198_244_50/0.7)]"
        >
          <Play size={22} fill="currentColor" />
          Training starten
        </motion.button>
      </motion.div>

      <motion.button
        whileTap={{ scale: 0.98 }}
        onClick={() => {
          haptic()
          openRunSheet()
        }}
        className="card mt-3 flex w-full items-center gap-3.5 p-4 text-left"
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-accent-soft text-accent-fg">
          <Footprints size={21} strokeWidth={2.3} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold">Lauf eintragen</span>
          <span className="block text-[14px] text-fg-2">Strecke, Zeit, Höhenmeter</span>
        </span>
        <ChevronRight size={18} className="shrink-0 text-fg-3" />
      </motion.button>

      {recent.length > 0 && (
        <>
          <SectionTitle>Training wiederholen</SectionTitle>
          <div className="flex flex-col gap-2.5">
            {recent.map((w) => (
              <motion.button
                key={w.workout.id}
                whileTap={{ scale: 0.985 }}
                onClick={() => repeat(w)}
                className="card flex items-center gap-3.5 p-4 text-left"
              >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-accent-soft text-accent-fg">
                  <Repeat size={20} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-semibold">
                    {w.title} <span className="font-normal text-fg-3">· {fmtRelativeDay(w.workout.date)}</span>
                  </span>
                  <span className="block truncate text-[14px] text-fg-2">
                    {w.blocks.map((b) => index.histories.get(b.exerciseId)?.exercise.name).filter(Boolean).join(', ')}
                  </span>
                </span>
              </motion.button>
            ))}
          </div>
        </>
      )}

      <Button variant="ghost" full className="mt-6" icon={<CalendarPlus size={19} />} onClick={() => setBackfill(true)}>
        Vergangenes Training nachtragen
      </Button>

      <Sheet
        open={backfill}
        onClose={() => setBackfill(false)}
        title="Training nachtragen"
        description="Für welchen Tag möchtest du ein Training eintragen?"
        footer={
          <Button
            size="lg"
            full
            onClick={() => {
              const row = startWorkout({ date, live: false })
              setBackfill(false)
              navigate(`/verlauf/${row.id}`, { state: { autoPick: true } })
            }}
          >
            Weiter
          </Button>
        }
      >
        <input
          type="date"
          value={date}
          max={todayISO()}
          onChange={(e) => setDate(e.target.value || todayISO())}
          className="mt-3 h-14 w-full rounded-[16px] bg-surface-2 px-4 text-[17px] font-semibold outline-none"
          aria-label="Datum"
        />
      </Sheet>
    </Page>
  )
}

/* ------------------------------------------------------------------ */

function SummarySheet({ workoutId, onClose }: { workoutId: string | null; onClose: () => void }) {
  const index = useIndex()
  const navigate = useNavigate()
  const [kept, setKept] = useState<string | null>(null)
  useEffect(() => {
    if (workoutId) setKept(workoutId)
  }, [workoutId])
  const summary = kept ? index.workoutById.get(kept) : undefined
  const prs = summary ? index.prEvents.filter((e) => e.workoutId === summary.workout.id) : []

  return (
    <Sheet open={Boolean(workoutId)} onClose={onClose}>
      {summary && (
        <div className="pt-4 text-center">
          <motion.div
            initial={{ scale: 0.4, rotate: -20, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 380, damping: 14, delay: 0.1 }}
            className="mx-auto flex size-20 items-center justify-center rounded-full bg-accent text-accent-ink shadow-[0_16px_40px_-12px_rgb(198_244_50/0.7)]"
          >
            <Flag size={34} strokeWidth={2.4} />
          </motion.div>
          <h2 className="mt-5 text-[26px] font-bold tracking-tight">Starkes Training!</h2>
          <p className="mt-1 text-[15px] text-fg-2">{summary.title} · {fmtLongDate(summary.workout.date)}</p>

          <div className="mt-6 grid grid-cols-2 gap-2.5 text-left">
            <SumTile label="Dauer" value={summary.durationMin != null ? fmtDuration(summary.durationMin) : '–'} />
            <SumTile label="Sätze" value={fmtInt(summary.setCount)} />
            <SumTile label="Volumen" value={fmtVolume(summary.volume)} />
            <SumTile label="Rekorde" value={fmtInt(prs.length)} gold={prs.length > 0} />
          </div>

          {prs.length > 0 && (
            <ul className="mt-4 flex flex-col gap-2 text-left">
              {prs.map((p) => (
                <li key={p.setId} className="flex items-center gap-3 rounded-[16px] bg-gold-soft px-4 py-3">
                  <Trophy size={18} className="text-gold" />
                  <span className="flex-1 text-[15px] font-semibold">{index.histories.get(p.exerciseId)?.exercise.name}</span>
                  <span className="font-display text-[15px] font-semibold">
                    {p.kind === 'reps' ? `${p.reps} Wdh.` : `${fmtNum(p.weight)} kg × ${p.reps}`}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <FeedShareRow workoutId={summary.workout.id} className="mt-4 text-left" />

          <div className="mt-3 grid gap-2.5">
            <Button
              size="lg"
              full
              onClick={() => {
                onClose()
                navigate('/')
              }}
            >
              Fertig
            </Button>
            <Button
              variant="ghost"
              full
              onClick={() => {
                onClose()
                navigate(`/verlauf/${summary.workout.id}`)
              }}
            >
              Details ansehen
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  )
}

function SumTile({ label, value, gold }: { label: string; value: string; gold?: boolean }) {
  return (
    <div className={`rounded-[18px] px-4 py-3.5 ${gold ? 'bg-gold-soft' : 'bg-surface-2'}`}>
      <p className="text-[12px] font-semibold uppercase tracking-[0.05em] text-fg-3">{label}</p>
      <p className="font-display mt-0.5 text-[24px] font-semibold tracking-tight">{value}</p>
    </div>
  )
}
