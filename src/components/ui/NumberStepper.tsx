import { motion } from 'motion/react'
import { Minus, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { fmtNum, parseDecimal } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { cn } from '../../lib/cn'

interface Props {
  label: string
  unit?: string
  value: number
  onChange: (n: number) => void
  step: number
  min?: number
  max?: number
  /** Kommazahlen erlauben (Gewicht) */
  decimal?: boolean
  size?: 'lg' | 'md'
  id?: string
}

const snapUp = (v: number, step: number) => Math.round((Math.floor(v / step + 1e-9) * step + step) * 100) / 100
const snapDown = (v: number, step: number) => Math.round((Math.ceil(v / step - 1e-9) * step - step) * 100) / 100

/**
 * Großes Zahlenfeld mit −/+ Buttons. Halten wiederholt den Schritt (schneller werdend).
 * Eintippen öffnet die Zahlen-Tastatur.
 */
export function NumberStepper({ label, unit, value, onChange, step, min = 0, max = 999, decimal, size = 'lg', id }: Props) {
  const [text, setText] = useState(fmtNum(value))
  const [editing, setEditing] = useState(false)
  const valueRef = useRef(value)
  valueRef.current = value

  useEffect(() => {
    if (!editing) setText(fmtNum(value))
  }, [value, editing])

  const clamp = (n: number) => Math.min(max, Math.max(min, n))

  const bump = (dir: 1 | -1) => {
    const v = valueRef.current
    const next = clamp(dir === 1 ? snapUp(v, step) : snapDown(v, step))
    if (next !== v) {
      valueRef.current = next
      onChange(next)
      haptic()
    }
  }

  // Gedrückt halten → wiederholen
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const stop = () => clearTimeout(timer.current)
  const start = (dir: 1 | -1) => {
    bump(dir)
    let delay = 380
    const loop = () => {
      timer.current = setTimeout(() => {
        bump(dir)
        delay = Math.max(55, delay * 0.78)
        loop()
      }, delay)
    }
    loop()
  }
  useEffect(() => stop, [])

  const big = size === 'lg'

  return (
    <div className="min-w-0 flex-1">
      <label htmlFor={id} className="mb-1.5 block px-1 text-[13px] font-medium text-fg-2">
        {label}
        {unit && <span className="text-fg-3"> · {unit}</span>}
      </label>
      <div className={cn('flex items-center gap-1 rounded-[20px] bg-surface-2 p-1.5', big ? 'h-[72px]' : 'h-[60px]')}>
        <StepButton dir={-1} label={`${label} verringern`} onStart={start} onStop={stop} big={big} disabled={value <= min} />
        <input
          id={id}
          value={text}
          inputMode={decimal ? 'decimal' : 'numeric'}
          enterKeyHint="done"
          autoComplete="off"
          onFocus={(e) => {
            setEditing(true)
            requestAnimationFrame(() => e.target.select())
          }}
          onChange={(e) => {
            const raw = e.target.value
            setText(raw)
            const n = decimal ? parseDecimal(raw) : Number.parseInt(raw, 10)
            if (Number.isFinite(n)) onChange(clamp(n))
          }}
          onBlur={() => {
            setEditing(false)
            setText(fmtNum(valueRef.current))
          }}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          className={cn(
            'font-display w-full min-w-0 flex-1 bg-transparent text-center font-semibold tracking-tight outline-none',
            big ? 'text-[34px]' : 'text-[26px]',
          )}
          aria-label={unit ? `${label} in ${unit}` : label}
        />
        <StepButton dir={1} label={`${label} erhöhen`} onStart={start} onStop={stop} big={big} disabled={value >= max} />
      </div>
    </div>
  )
}

function StepButton({
  dir,
  label,
  onStart,
  onStop,
  big,
  disabled,
}: {
  dir: 1 | -1
  label: string
  onStart: (d: 1 | -1) => void
  onStop: () => void
  big: boolean
  disabled?: boolean
}) {
  const Icon = dir === 1 ? Plus : Minus
  return (
    <motion.button
      type="button"
      aria-label={label}
      disabled={disabled}
      whileTap={{ scale: 0.88 }}
      transition={{ type: 'spring', stiffness: 800, damping: 30 }}
      onPointerDown={(e) => {
        e.preventDefault()
        ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
        onStart(dir)
      }}
      onPointerUp={onStop}
      onPointerCancel={onStop}
      onPointerLeave={onStop}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onStart(dir)
          onStop()
        }
      }}
      className={cn(
        'flex shrink-0 items-center justify-center rounded-[15px] bg-surface text-fg shadow-[0_1px_2px_rgb(0_0_0/0.06)] disabled:opacity-35 dark:bg-surface-3',
        big ? 'size-[58px]' : 'size-[48px]',
      )}
    >
      <Icon size={big ? 24 : 20} strokeWidth={2.6} />
    </motion.button>
  )
}
