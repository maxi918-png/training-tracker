import { AnimatePresence, motion } from 'motion/react'
import { ChevronRight, Plus, SkipForward, Timer } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useIndex } from '../../data/useIndex'
import { useSession } from '../../data/session'
import { fmtClock } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { TabBar } from '../layout/TabBar'

function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}

/** Untere Leiste: Pausen-Timer, Hinweis auf laufendes Training und Tab-Leiste */
export function BottomChrome() {
  const { activeWorkout } = useIndex()
  const location = useLocation()
  const onTraining = location.pathname.startsWith('/training')

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40">
      <div className="mx-auto flex max-w-xl flex-col items-stretch gap-2 px-3 pb-2">
        <RestTimerPill />
        <AnimatePresence>
          {activeWorkout && !onTraining && <ActiveWorkoutBar startedAt={activeWorkout.started_at!} />}
        </AnimatePresence>
      </div>
      <TabBar trainingActive={Boolean(activeWorkout)} />
    </div>
  )
}

function ActiveWorkoutBar({ startedAt }: { startedAt: string }) {
  const navigate = useNavigate()
  const now = useNow()
  const elapsed = (now - new Date(startedAt).getTime()) / 1000
  return (
    <motion.button
      layout
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ type: 'spring', stiffness: 500, damping: 36 }}
      whileTap={{ scale: 0.98 }}
      onClick={() => navigate('/training')}
      className="pointer-events-auto flex h-14 items-center gap-3 rounded-[20px] bg-accent px-4 text-accent-ink shadow-float"
    >
      <span className="relative flex size-2.5">
        <span className="absolute inset-0 animate-ping rounded-full bg-accent-ink/40" />
        <span className="relative size-2.5 rounded-full bg-accent-ink" />
      </span>
      <span className="flex-1 text-left text-[16px] font-semibold">Training läuft</span>
      <span className="font-display text-[17px] font-semibold">{fmtClock(elapsed)}</span>
      <ChevronRight size={20} strokeWidth={2.5} />
    </motion.button>
  )
}

function RestTimerPill() {
  const rest = useSession((s) => s.rest)
  const stopRest = useSession((s) => s.stopRest)
  const extendRest = useSession((s) => s.extendRest)
  const now = useNow(250)
  const [doneFlash, setDoneFlash] = useState(false)

  const remaining = rest ? Math.ceil((rest.endsAt - now) / 1000) : 0
  const finished = Boolean(rest) && remaining <= 0

  useEffect(() => {
    if (!finished || !rest) return
    // Nur melden, wenn die Pause gerade eben abgelaufen ist (nicht nach Stunden beim Öffnen der App)
    if (Date.now() - rest.endsAt < 10_000) {
      haptic('success')
      setDoneFlash(true)
    }
    stopRest()
  }, [finished, rest, stopRest])

  useEffect(() => {
    if (!doneFlash) return
    const t = setTimeout(() => setDoneFlash(false), 3500)
    return () => clearTimeout(t)
  }, [doneFlash])

  const pct = rest ? Math.max(0, Math.min(1, remaining / rest.duration)) : 0
  const R = 15
  const C = 2 * Math.PI * R

  return (
    <AnimatePresence mode="popLayout">
      {rest && !finished ? (
        <motion.div
          key="rest"
          layout
          initial={{ opacity: 0, y: 16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 500, damping: 36 }}
          className="glass pointer-events-auto flex h-14 items-center gap-3 rounded-[20px] pl-2.5 pr-1.5 shadow-float ring-1 ring-line"
          role="timer"
          aria-label={`Pause, noch ${remaining} Sekunden`}
        >
          <svg width="36" height="36" className="-rotate-90" aria-hidden>
            <circle cx="18" cy="18" r={R} fill="none" stroke="var(--surface-3)" strokeWidth="3.5" />
            <circle
              cx="18"
              cy="18"
              r={R}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - pct)}
              style={{ transition: 'stroke-dashoffset 0.25s linear' }}
            />
          </svg>
          <div className="flex-1">
            <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-fg-3">Pause</p>
            <p className="font-display -mt-0.5 text-[20px] font-semibold leading-tight">{fmtClock(remaining)}</p>
          </div>
          <button
            onClick={() => {
              haptic()
              extendRest(15)
            }}
            className="flex h-11 items-center gap-1 rounded-[14px] bg-surface-2 px-3 text-[15px] font-semibold active:bg-surface-3"
          >
            <Plus size={16} strokeWidth={2.6} />
            15 s
          </button>
          <button
            onClick={() => {
              haptic()
              stopRest()
            }}
            aria-label="Pause überspringen"
            className="flex size-11 items-center justify-center rounded-[14px] text-fg-2 active:bg-surface-2"
          >
            <SkipForward size={20} />
          </button>
        </motion.div>
      ) : doneFlash ? (
        <motion.div
          key="done"
          layout
          initial={{ opacity: 0, y: 16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 500, damping: 30 }}
          onClick={() => setDoneFlash(false)}
          className="pointer-events-auto flex h-14 items-center gap-3 rounded-[20px] bg-fg px-4 text-bg shadow-float"
          role="status"
        >
          <Timer size={22} />
          <span className="text-[16px] font-semibold">Pause vorbei – auf zum nächsten Satz!</span>
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}
