import { motion } from 'motion/react'
import { cn } from '../../lib/cn'
import { haptic } from '../../lib/haptics'

interface Props {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Vorlesetext, z. B. „Bankdrücken anzeigen“ */
  label: string
  disabled?: boolean
  className?: string
}

/** Schalter im iOS-Stil mit 44 px hoher Tippfläche */
export function Switch({ checked, onChange, label, disabled, className }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        haptic()
        onChange(!checked)
      }}
      className={cn('flex h-11 shrink-0 items-center disabled:opacity-40', className)}
    >
      <span className={cn('relative h-[31px] w-[51px] rounded-full transition-colors', checked ? 'bg-accent' : 'bg-surface-3')}>
        <motion.span
          layout
          transition={{ type: 'spring', stiffness: 600, damping: 35 }}
          className={cn('absolute top-[2px] size-[27px] rounded-full bg-white shadow', checked ? 'right-[2px]' : 'left-[2px]')}
        />
      </span>
    </button>
  )
}
