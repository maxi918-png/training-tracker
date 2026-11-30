import { motion } from 'motion/react'
import { ChevronRight, Trophy } from 'lucide-react'
import { Link } from 'react-router'
import type { WorkoutSummary } from '../lib/analytics'
import { fmtDuration, fmtRelativeDay, fmtVolume, plural } from '../lib/format'
import { useIndex } from '../data/useIndex'

/** Kompakte Karte für ein Training (Startseite, Verlauf) */
export function WorkoutCard({ summary }: { summary: WorkoutSummary }) {
  const index = useIndex()
  const names = summary.blocks
    .map((b) => index.histories.get(b.exerciseId)?.exercise.name)
    .filter(Boolean)
  const d = new Date(`${summary.workout.date}T12:00:00`)

  return (
    <motion.div whileTap={{ scale: 0.985 }} transition={{ type: 'spring', stiffness: 600, damping: 35 }}>
      <Link to={`/verlauf/${summary.workout.id}`} className="card flex items-center gap-4 p-4">
        <div className="flex size-[52px] shrink-0 flex-col items-center justify-center rounded-[16px] bg-surface-2">
          <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-accent-fg">
            {d.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '')}
          </span>
          <span className="font-display -mt-0.5 text-[21px] font-bold leading-none">{d.getDate()}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-[16px] font-semibold tracking-tight">{summary.title}</p>
            {summary.prCount > 0 && (
              <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-gold-soft px-1.5 py-0.5 text-[11px] font-bold text-gold">
                <Trophy size={11} strokeWidth={2.8} />
                {summary.prCount}
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-[14px] text-fg-2">{names.join(' · ')}</p>
          <p className="mt-1 text-[13px] text-fg-3">
            {fmtRelativeDay(summary.workout.date)} · {plural(summary.setCount, 'Satz', 'Sätze')} · {fmtVolume(summary.volume)}
            {summary.durationMin != null && summary.durationMin > 0 && ` · ${fmtDuration(summary.durationMin)}`}
          </p>
        </div>
        <ChevronRight size={18} className="shrink-0 text-fg-3" />
      </Link>
    </motion.div>
  )
}
