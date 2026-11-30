import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { Logo } from '../../components/Logo'

interface Props {
  title: string
  subtitle?: ReactNode
  children: ReactNode
  footer?: ReactNode
}

export function AuthLayout({ title, subtitle, children, footer }: Props) {
  return (
    <div className="relative mx-auto flex min-h-dvh max-w-md flex-col overflow-hidden px-6 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-[calc(env(safe-area-inset-top)+48px)]">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-56 left-1/2 size-[520px] -translate-x-1/2 rounded-full bg-accent/25 blur-[110px] dark:bg-accent/15"
      />
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex flex-1 flex-col"
      >
        <Logo className="size-16 rounded-[18px] shadow-float" />
        <h1 className="mt-7 text-[34px] font-bold leading-[1.1] tracking-[-0.02em]">{title}</h1>
        {subtitle && <p className="mt-2.5 text-[17px] leading-relaxed text-fg-2">{subtitle}</p>}
        <div className="mt-8">{children}</div>
        <div className="flex-1" />
        {footer && <div className="mt-10 text-center text-[15px] text-fg-2">{footer}</div>}
      </motion.div>
    </div>
  )
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <motion.p
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      role="alert"
      className="rounded-[14px] bg-danger-soft px-4 py-3 text-[15px] leading-snug text-danger"
    >
      {message}
    </motion.p>
  )
}
