import { motion } from 'motion/react'
import { ChevronRight, Footprints, Trophy } from 'lucide-react'
import { openRunSheet } from '../data/runSheet'
import { fmtRelativeDay } from '../lib/format'
import { fmtHm, fmtKm, fmtPace, fmtRunTime, type RunSummary } from '../lib/running'
import { RUN_KINDS } from '../lib/types'

/** Kompakte Karte für einen Lauf – gleiche Form wie die Trainingskarte, öffnet das Lauf-Fenster */
export function RunCard({ summary }: { summary: RunSummary }) {
  const r = summary.run
  const d = new Date(`${r.date}T12:00:00`)
  const title = RUN_KINDS.find((k) => k.value === r.kind)?.title ?? 'Lauf'

  return (
    <motion.div whileTap={{ scale: 0.985 }} transition={{ type: 'spring', stiffness: 600, damping: 35 }}>
      <button onClick={() => openRunSheet({ runId: r.id })} className="card flex w-full items-center gap-4 p-4 text-left">
        <div className="flex size-[52px] shrink-0 flex-col items-center justify-center rounded-[16px] bg-surface-2">
          <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-accent-fg">
            {d.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '')}
          </span>
          <span className="font-display -mt-0.5 text-[21px] font-bold leading-none">{d.getDate()}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <Footprints size={16} strokeWidth={2.4} className="shrink-0 text-accent-fg" aria-hidden />
            <p className="truncate text-[16px] font-semibold tracking-tight">
              {title} · {fmtKm(r.distance_m)}
            </p>
            {summary.record && (
              <span className="flex shrink-0 items-center rounded-full bg-gold-soft px-1.5 py-0.5 text-gold" aria-label="Bestwert">
                <Trophy size={11} strokeWidth={2.8} />
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-[14px] text-fg-2">
            {fmtRunTime(r.duration_s)} · {fmtPace(summary.pace)} /km
            {r.elevation_gain_m ? ` · ${fmtHm(r.elevation_gain_m)}` : ''}
          </p>
          <p className="mt-1 truncate text-[13px] text-fg-3">
            {fmtRelativeDay(r.date)}
            {summary.cls ? ` · ${summary.cls.name}` : ''}
            {r.avg_heart_rate ? ` · Ø ${r.avg_heart_rate} bpm` : ''}
          </p>
        </div>
        <ChevronRight size={18} className="shrink-0 text-fg-3" />
      </button>
    </motion.div>
  )
}
