import { motion } from 'motion/react'
import { ChevronLeft, CloudOff } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { cn } from '../../lib/cn'
import { useData } from '../../data/store'

interface PageProps {
  title: string
  /** Text oberhalb des großen Titels (z. B. Datum) */
  eyebrow?: ReactNode
  subtitle?: ReactNode
  /** Zurück-Ziel, falls es keinen Verlauf gibt (z. B. nach Neuladen) */
  backTo?: string
  actions?: ReactNode
  children: ReactNode
  /** Inhalt ohne Seitenabstand (z. B. für randlose Listen) */
  bleed?: boolean
  className?: string
}

/**
 * Seitenrahmen im iOS-Stil: großer Titel, beim Scrollen eine kompakte,
 * durchscheinende Kopfzeile mit kleinem Titel.
 */
export function Page({ title, eyebrow, subtitle, backTo, actions, children, bleed, className }: PageProps) {
  const sentinel = useRef<HTMLDivElement>(null)
  const [scrolled, setScrolled] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const pending = useData((s) => s.outbox.length)
  const offline = useData((s) => s.status === 'offline')

  useEffect(() => {
    const el = sentinel.current
    if (!el) return
    const io = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting), {
      rootMargin: '-56px 0px 0px 0px',
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    document.title = `${title} · Satzbuch`
  }, [title])

  const goBack = () => {
    if (location.key !== 'default' && window.history.length > 1) navigate(-1)
    else navigate(backTo ?? '/', { replace: true })
  }

  return (
    <div className={cn('min-h-dvh pb-[calc(env(safe-area-inset-bottom)+132px)]', className)}>
      {/* Kompakte Kopfzeile */}
      <header
        className={cn(
          'sticky top-0 z-30 pt-safe transition-[background-color,box-shadow] duration-200',
          scrolled ? 'glass shadow-[0_1px_0_var(--line)]' : 'bg-transparent',
        )}
      >
        <div className="flex h-12 items-center gap-1 px-2">
          <div className="flex min-w-[44px] items-center">
            {backTo !== undefined && (
              <motion.button
                whileTap={{ scale: 0.92 }}
                onClick={goBack}
                className="flex h-11 items-center gap-0.5 rounded-full pl-1 pr-3 text-[17px] font-medium text-accent-fg active:bg-surface-2"
                aria-label="Zurück"
              >
                <ChevronLeft size={26} strokeWidth={2.4} />
                <span className="sr-only sm:not-sr-only">Zurück</span>
              </motion.button>
            )}
          </div>
          <motion.p
            className="flex-1 truncate text-center text-[17px] font-semibold"
            animate={{ opacity: scrolled ? 1 : 0, y: scrolled ? 0 : 4 }}
            transition={{ duration: 0.18 }}
            aria-hidden={!scrolled}
          >
            {title}
          </motion.p>
          <div className="flex min-w-[44px] items-center justify-end gap-1">
            {offline && pending > 0 && (
              <span
                className="flex h-8 items-center gap-1.5 rounded-full bg-surface-2 px-2.5 text-[12px] font-semibold text-fg-2"
                title="Änderungen werden hochgeladen, sobald du wieder online bist"
              >
                <CloudOff size={14} />
                Offline
              </span>
            )}
            {actions}
          </div>
        </div>
      </header>

      {/* Großer Titel */}
      <div className="px-5 pb-2">
        {eyebrow && <p className="mb-0.5 text-[14px] font-semibold uppercase tracking-[0.06em] text-fg-3">{eyebrow}</p>}
        <h1 className="text-[34px] font-bold leading-[1.1] tracking-[-0.02em]">{title}</h1>
        {subtitle && <div className="mt-1.5 text-[16px] text-fg-2">{subtitle}</div>}
      </div>
      <div ref={sentinel} aria-hidden className="h-px" />

      <div className={cn(!bleed && 'px-5')}>{children}</div>
    </div>
  )
}
