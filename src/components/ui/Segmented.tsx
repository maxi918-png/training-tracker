import { motion } from 'motion/react'
import { useId } from 'react'
import { cn } from '../../lib/cn'
import { haptic } from '../../lib/haptics'

interface Option<T extends string> {
  value: T
  label: string
}

interface Props<T extends string> {
  options: Option<T>[]
  value: T
  onChange: (v: T) => void
  size?: 'md' | 'sm'
  className?: string
  ariaLabel?: string
}

/** iOS-artiger Segment-Schalter mit gleitender Markierung */
export function Segmented<T extends string>({ options, value, onChange, size = 'md', className, ariaLabel }: Props<T>) {
  const id = useId()
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn('flex rounded-[14px] bg-surface-2 p-1', size === 'md' ? 'h-11' : 'h-10', className)}
    >
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => {
              if (!active) {
                haptic()
                onChange(o.value)
              }
            }}
            className={cn(
              'relative flex-1 rounded-[10px] px-2 text-[14px] font-semibold transition-colors',
              active ? 'text-fg' : 'text-fg-2',
            )}
          >
            {active && (
              <motion.span
                layoutId={`seg-${id}`}
                className="absolute inset-0 rounded-[10px] bg-surface shadow-[0_1px_3px_rgb(0_0_0/0.12)] dark:bg-surface-3"
                transition={{ type: 'spring', stiffness: 550, damping: 38 }}
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        )
      })}
    </div>
  )
}

/** Horizontale Chip-Leiste (z. B. Zeitraum oder Muskelgruppe) */
export function ChipRow<T extends string>({ options, value, onChange, className }: Props<T>) {
  return (
    <div className={cn('no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5', className)}>
      {options.map((o) => {
        const active = o.value === value
        return (
          <motion.button
            key={o.value}
            type="button"
            whileTap={{ scale: 0.95 }}
            aria-pressed={active}
            onClick={() => {
              haptic()
              onChange(o.value)
            }}
            className={cn(
              'h-10 shrink-0 rounded-full px-4 text-[14px] font-semibold transition-colors',
              active ? 'bg-fg text-bg' : 'bg-surface-2 text-fg-2',
            )}
          >
            {o.label}
          </motion.button>
        )
      })}
    </div>
  )
}
