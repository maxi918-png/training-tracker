import { AnimatePresence, motion, useDragControls } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { cn } from '../../lib/cn'
import { IconButton } from './Button'

/** Höhe der Bildschirmtastatur (iOS), damit Sheets darüber bleiben */
function useKeyboardInset() {
  const [inset, setInset] = useState(0)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => setInset(Math.max(0, window.innerHeight - vv.height - vv.offsetTop))
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    update()
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [])
  return inset
}

interface SheetProps {
  open: boolean
  onClose: () => void
  title?: ReactNode
  description?: ReactNode
  children: ReactNode
  footer?: ReactNode
  /** feste Höhe (z. B. für Listen mit Suche), sonst passt sich das Sheet dem Inhalt an */
  tall?: boolean
  className?: string
}

export function Sheet({ open, onClose, title, description, children, footer, tall, className }: SheetProps) {
  const controls = useDragControls()
  const keyboard = useKeyboardInset()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50" role="presentation">
          <motion.div
            className="absolute inset-0 bg-[var(--scrim)] backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === 'string' ? title : undefined}
            className={cn(
              'absolute inset-x-0 mx-auto flex max-w-xl flex-col rounded-t-[30px] border-t border-line bg-surface shadow-float',
              tall ? 'h-[88dvh]' : 'max-h-[90dvh]',
              className,
            )}
            style={{ bottom: keyboard }}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 36, stiffness: 420, mass: 0.9 }}
            drag="y"
            dragListener={false}
            dragControls={controls}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 110 || info.velocity.y > 650) onClose()
            }}
          >
            <div className="shrink-0 touch-none cursor-grab px-5 pt-2.5" onPointerDown={(e) => controls.start(e)}>
              <div className="mx-auto h-1.5 w-10 rounded-full bg-line-strong" />
              {(title || description) && (
                <div className="flex items-start gap-3 pb-2 pt-3">
                  <div className="min-w-0 flex-1">
                    {title && <h2 className="text-[20px] font-bold tracking-tight">{title}</h2>}
                    {description && <p className="mt-0.5 text-[15px] text-fg-2">{description}</p>}
                  </div>
                  <IconButton label="Schließen" tone="filled" size={36} onClick={onClose} className="-mr-1 mt-0.5">
                    <X size={18} strokeWidth={2.5} />
                  </IconButton>
                </div>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">{children}</div>
            {footer && (
              <div className="shrink-0 border-t border-line px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
                {footer}
              </div>
            )}
            {!footer && <div className="h-[max(12px,env(safe-area-inset-bottom))] shrink-0" />}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

interface ConfirmProps {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  message?: ReactNode
  confirmLabel: string
  destructive?: boolean
}

/** Bestätigungsdialog als Sheet */
export function ConfirmSheet({ open, onClose, onConfirm, title, message, confirmLabel, destructive }: ConfirmProps) {
  return (
    <Sheet open={open} onClose={onClose}>
      <div className="pt-4 text-center">
        <h2 className="text-[20px] font-bold tracking-tight">{title}</h2>
        {message && <p className="mx-auto mt-2 max-w-sm text-[15px] leading-relaxed text-fg-2">{message}</p>}
        <div className="mt-6 grid gap-2.5">
          <motion.button
            whileTap={{ scale: 0.98 }}
            className={cn(
              'h-14 rounded-[18px] text-[17px] font-semibold',
              destructive ? 'bg-danger text-white' : 'bg-accent text-accent-ink',
            )}
            onClick={() => {
              onConfirm()
              onClose()
            }}
          >
            {confirmLabel}
          </motion.button>
          <button className="h-12 rounded-[16px] text-[16px] font-medium text-fg-2 active:bg-surface-2" onClick={onClose}>
            Abbrechen
          </button>
        </div>
      </div>
    </Sheet>
  )
}
