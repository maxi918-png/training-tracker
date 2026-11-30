import { motion, type HTMLMotionProps } from 'motion/react'
import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline'
type Size = 'lg' | 'md' | 'sm'

const variants: Record<Variant, string> = {
  primary:
    'bg-accent text-accent-ink font-semibold shadow-[0_10px_30px_-12px_rgb(170_220_30/0.65)] active:brightness-95',
  secondary: 'bg-surface-2 text-fg font-semibold active:bg-surface-3',
  ghost: 'bg-transparent text-fg-2 font-medium active:bg-surface-2',
  danger: 'bg-danger-soft text-danger font-semibold',
  outline: 'bg-transparent text-fg font-semibold ring-1 ring-inset ring-line-strong active:bg-surface-2',
}

const sizes: Record<Size, string> = {
  lg: 'h-14 px-6 text-[17px] rounded-[18px] gap-2.5',
  md: 'h-12 px-5 text-[16px] rounded-[15px] gap-2',
  sm: 'h-11 px-4 text-[15px] rounded-[13px] gap-1.5',
}

export interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: Variant
  size?: Size
  icon?: ReactNode
  full?: boolean
  loading?: boolean
  children?: ReactNode
}

export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  full,
  loading,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <motion.button
      type={type}
      whileTap={disabled || loading ? undefined : { scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 700, damping: 35 }}
      className={cn(
        'relative inline-flex select-none items-center justify-center whitespace-nowrap transition-[background-color,opacity,filter] duration-150 disabled:opacity-45',
        variants[variant],
        sizes[size],
        full && 'w-full',
        className,
      )}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Dots /> : icon}
      {children && <span className={cn(loading && 'opacity-0', 'contents')}>{children}</span>}
    </motion.button>
  )
}

/** Dezente Lade-Punkte für Buttons */
function Dots() {
  return (
    <span className="flex items-center gap-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="size-1.5 rounded-full bg-current"
          animate={{ opacity: [0.25, 1, 0.25] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }}
        />
      ))}
    </span>
  )
}

interface IconButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  label: string
  children: ReactNode
  tone?: 'plain' | 'filled' | 'accent'
  size?: number
}

/** Runder Icon-Button mit mindestens 44 × 44 pt Touch-Fläche */
export function IconButton({ label, children, tone = 'plain', size = 44, className, type = 'button', ...rest }: IconButtonProps) {
  return (
    <motion.button
      type={type}
      aria-label={label}
      title={label}
      whileTap={{ scale: 0.9 }}
      transition={{ type: 'spring', stiffness: 700, damping: 30 }}
      style={{ width: size, height: size }}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-40',
        tone === 'plain' && 'text-fg-2 active:bg-surface-2',
        tone === 'filled' && 'bg-surface-2 text-fg active:bg-surface-3',
        tone === 'accent' && 'bg-accent text-accent-ink',
        className,
      )}
      {...rest}
    >
      {children}
    </motion.button>
  )
}
