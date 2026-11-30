import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} aria-hidden />
}

/** Platzhalter für Listen und Karten während des ersten Ladens */
export function CardSkeleton({ lines = 2, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn('card p-5', className)} aria-busy="true" aria-label="Wird geladen">
      <Skeleton className="h-5 w-1/3" />
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} className={cn('mt-3 h-4', i % 2 ? 'w-1/2' : 'w-4/5')} />
      ))}
    </div>
  )
}

interface EmptyProps {
  icon: ReactNode
  title: string
  text?: ReactNode
  action?: ReactNode
  className?: string
}

export function EmptyState({ icon, title, text, action, className }: EmptyProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className={cn('flex flex-col items-center px-6 py-10 text-center', className)}
    >
      <div className="relative mb-5">
        <div className="absolute inset-0 scale-150 rounded-full bg-accent/20 blur-2xl" />
        <div className="relative flex size-[72px] items-center justify-center rounded-[24px] bg-surface-2 text-accent-fg ring-1 ring-line">
          {icon}
        </div>
      </div>
      <h3 className="text-[19px] font-bold tracking-tight">{title}</h3>
      {text && <p className="mt-1.5 max-w-xs text-[15px] leading-relaxed text-fg-2">{text}</p>}
      {action && <div className="mt-6 w-full max-w-xs">{action}</div>}
    </motion.div>
  )
}

interface RingProps {
  value: number
  max: number
  size?: number
  stroke?: number
  children?: ReactNode
}

/** Fortschrittsring (z. B. Wochenziel) */
export function ProgressRing({ value, max, size = 76, stroke = 8, children }: RingProps) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const pct = max > 0 ? Math.min(1, value / max) : 0
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - pct) }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1], delay: 0.1 }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  )
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 mt-8 flex items-end justify-between px-1">
      <h2 className="text-[20px] font-bold tracking-tight">{children}</h2>
      {action}
    </div>
  )
}
