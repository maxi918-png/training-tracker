import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { fmtNum } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { cn } from '../../lib/cn'
import { RPE_VALUES } from './helpers'

/** Optionale RPE-Angabe (Anstrengung 6–10), standardmäßig eingeklappt */
export function RpePicker({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const [open, setOpen] = useState(value != null)
  return (
    <div>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex h-11 items-center gap-1.5 px-1 text-[14px] font-semibold text-fg-2"
      >
        RPE {value != null ? fmtNum(value) : <span className="font-normal text-fg-3">(optional)</span>}
        <ChevronDown size={16} className={cn('transition-transform', open && 'rotate-180')} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
              {RPE_VALUES.map((v) => (
                <button
                  key={v}
                  onClick={() => {
                    haptic()
                    onChange(value === v ? null : v)
                  }}
                  aria-pressed={value === v}
                  className={cn(
                    'font-display h-11 min-w-[46px] shrink-0 rounded-[12px] px-2 text-[16px] font-semibold transition-colors',
                    value === v ? 'bg-fg text-bg' : 'bg-surface-2 text-fg-2',
                  )}
                >
                  {fmtNum(v)}
                </button>
              ))}
            </div>
            <p className="px-1 pt-1 text-[12px] text-fg-3">10 = nichts mehr drin · 8 = noch 2 Wiederholungen möglich</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
