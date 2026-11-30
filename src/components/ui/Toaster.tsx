import { AnimatePresence, motion } from 'motion/react'
import { CircleCheck, Info, TriangleAlert, Trophy } from 'lucide-react'
import { useToasts, type ToastKind } from '../../lib/toast'
import { cn } from '../../lib/cn'

const icons: Record<ToastKind, typeof Info> = {
  info: Info,
  success: CircleCheck,
  error: TriangleAlert,
  record: Trophy,
}

export function Toaster() {
  const { toasts, dismiss } = useToasts()
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 px-4 pt-[calc(env(safe-area-inset-top)+10px)]">
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const Icon = icons[t.kind]
          const record = t.kind === 'record'
          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: -24, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.96, transition: { duration: 0.18 } }}
              transition={{ type: 'spring', stiffness: 520, damping: 34 }}
              onClick={() => dismiss(t.id)}
              role={t.kind === 'error' ? 'alert' : 'status'}
              className={cn(
                'pointer-events-auto relative flex w-full max-w-md items-center gap-3 overflow-hidden rounded-[22px] px-4 py-3.5 shadow-float',
                record ? 'bg-[#16160f] text-white ring-1 ring-gold/40' : 'glass ring-1 ring-line',
              )}
            >
              {record && (
                <motion.div
                  aria-hidden
                  className="absolute inset-0 bg-[linear-gradient(110deg,transparent_20%,rgb(255_197_61/0.22)_45%,transparent_70%)]"
                  initial={{ x: '-100%' }}
                  animate={{ x: '100%' }}
                  transition={{ duration: 1.4, ease: 'easeInOut', delay: 0.15 }}
                />
              )}
              <motion.span
                initial={record ? { scale: 0.3, rotate: -25 } : false}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 420, damping: 12, delay: 0.05 }}
                className={cn(
                  'relative flex size-10 shrink-0 items-center justify-center rounded-full',
                  t.kind === 'record' && 'bg-gold/20 text-[#ffc53d]',
                  t.kind === 'success' && 'bg-accent-soft text-accent-fg',
                  t.kind === 'info' && 'bg-surface-3 text-fg-2',
                  t.kind === 'error' && 'bg-danger-soft text-danger',
                )}
              >
                <Icon size={20} strokeWidth={2.4} />
              </motion.span>
              <div className="relative min-w-0 flex-1">
                <p className="text-[15px] font-semibold leading-tight">{t.title}</p>
                {t.message && (
                  <p className={cn('mt-0.5 text-[14px] leading-snug', record ? 'text-white/70' : 'text-fg-2')}>
                    {t.message}
                  </p>
                )}
              </div>
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
