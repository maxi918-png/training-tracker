import { motion } from 'motion/react'
import { Trophy } from 'lucide-react'
import { PR_LABEL, type PRKind } from '../../lib/analytics'
import { fmtNum } from '../../lib/format'
import type { WorkoutSet } from '../../lib/types'
import { cn } from '../../lib/cn'

interface Props {
  set: WorkoutSet
  index: number
  pr?: PRKind
  bodyweight?: boolean
  onClick?: () => void
  justAdded?: boolean
}

export function weightLabel(weight: number, bodyweight?: boolean) {
  if (bodyweight) return weight > 0 ? `+${fmtNum(weight)} kg` : 'Körpergewicht'
  return `${fmtNum(weight)} kg`
}

export function SetRow({ set, index, pr, bodyweight, onClick, justAdded }: Props) {
  return (
    <motion.button
      layout="position"
      initial={justAdded ? { opacity: 0, y: -8, scale: 0.98 } : false}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: -24, transition: { duration: 0.18 } }}
      transition={{ type: 'spring', stiffness: 520, damping: 36 }}
      whileTap={{ scale: 0.985 }}
      onClick={onClick}
      aria-label={`Satz ${index}: ${weightLabel(set.weight_kg, bodyweight)}, ${set.reps} Wiederholungen. Antippen zum Bearbeiten`}
      className={cn(
        'relative flex h-[52px] w-full items-center gap-3 overflow-hidden rounded-[16px] px-3 text-left transition-colors',
        pr ? 'bg-gold-soft' : 'bg-surface-2/70 active:bg-surface-3',
      )}
    >
      {pr && justAdded && (
        <motion.span
          aria-hidden
          className="absolute inset-0 bg-[linear-gradient(110deg,transparent_25%,rgb(255_197_61/0.35)_50%,transparent_75%)]"
          initial={{ x: '-100%' }}
          animate={{ x: '100%' }}
          transition={{ duration: 1.1, ease: 'easeInOut', delay: 0.1 }}
        />
      )}
      <span
        className={cn(
          'font-display relative flex size-8 shrink-0 items-center justify-center rounded-full text-[15px] font-bold',
          pr ? 'bg-gold text-[#1a1400]' : 'bg-surface text-fg-2 dark:bg-surface-3',
        )}
      >
        {index}
      </span>
      <span className="font-display relative flex-1 text-[19px] font-semibold tracking-tight">
        {weightLabel(set.weight_kg, bodyweight)}
        <span className="mx-1.5 text-fg-3">×</span>
        {set.reps}
      </span>
      {set.rpe != null && (
        <span className="relative rounded-full bg-surface px-2 py-0.5 text-[12px] font-semibold text-fg-2 dark:bg-surface-3">
          RPE {fmtNum(set.rpe)}
        </span>
      )}
      {pr && (
        <span className="relative flex items-center gap-1 text-[12px] font-bold text-gold" title={PR_LABEL[pr]}>
          <Trophy size={15} strokeWidth={2.5} />
          PR
        </span>
      )}
    </motion.button>
  )
}
