import { motion } from 'motion/react'
import { Suspense, useEffect } from 'react'
import { ScrollRestoration, useLocation, useNavigate, useOutlet } from 'react-router'
import { BottomChrome } from '../workout/BottomChrome'
import { RunSheet } from '../../features/running/RunSheet'
import { CardSkeleton, Skeleton } from '../ui/Feedback'

export function PageFallback() {
  return (
    <div className="px-5 pt-[calc(env(safe-area-inset-top)+56px)]">
      <Skeleton className="h-9 w-1/2" />
      <CardSkeleton className="mt-6" lines={3} />
      <CardSkeleton className="mt-4" />
    </div>
  )
}

export function AppShell() {
  const location = useLocation()
  const outlet = useOutlet()
  const depth = location.pathname.split('/').filter(Boolean).length
  const navigate = useNavigate()

  // Einladungslink geöffnet, bevor man angemeldet war → jetzt weiter zur Einladung
  useEffect(() => {
    try {
      const code = localStorage.getItem('satzbuch-invite')
      if (code) navigate(`/freund/${code}`, { replace: true })
    } catch {
      /* egal */
    }
  }, [navigate])

  return (
    <>
      <motion.main
        key={location.pathname}
        initial={{ opacity: 0, x: depth > 1 ? 28 : 0, y: depth > 1 ? 0 : 6 }}
        animate={{ opacity: 1, x: 0, y: 0 }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        className="mx-auto max-w-xl"
      >
        <Suspense fallback={<PageFallback />}>{outlet}</Suspense>
      </motion.main>
      <BottomChrome />
      <RunSheet />
      <ScrollRestoration />
    </>
  )
}
