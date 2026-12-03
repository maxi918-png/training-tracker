import { lazy, useState, type ReactNode } from 'react'
import { createHashRouter, Navigate, RouterProvider } from 'react-router'
import { motion } from 'motion/react'
import { AppShell } from './components/layout/AppShell'
import { Logo } from './components/Logo'
import { useAuth } from './lib/auth'
import { supabaseConfigured } from './lib/supabase'
import LoginPage from './features/auth/LoginPage'
import RegisterPage from './features/auth/RegisterPage'
import { ForgotPasswordPage, NewPasswordPage } from './features/auth/PasswordPages'
import DashboardPage from './features/dashboard/DashboardPage'
import TrainingPage from './features/workout/TrainingPage'
import InvitePage from './features/feed/InvitePage'

// Seltener genutzte Seiten (u. a. mit Diagramm-Bibliothek) erst bei Bedarf laden
const HistoryPage = lazy(() => import('./features/history/HistoryPage'))
const WorkoutDetailPage = lazy(() => import('./features/history/WorkoutDetailPage'))
const ProgressPage = lazy(() => import('./features/progress/ProgressPage'))
const ExerciseProgressPage = lazy(() => import('./features/progress/ExerciseProgressPage'))
const ProfilePage = lazy(() => import('./features/profile/ProfilePage'))
const MyExercisesPage = lazy(() => import('./features/profile/MyExercisesPage'))
const FeedPage = lazy(() => import('./features/feed/FeedPage'))
const FriendsPage = lazy(() => import('./features/feed/FriendsPage'))

function RequireAuth({ children }: { children: ReactNode }) {
  const status = useAuth((s) => s.status)
  if (status === 'signedOut') return <Navigate to="/login" replace />
  return <>{children}</>
}

function GuestOnly({ children }: { children: ReactNode }) {
  const status = useAuth((s) => s.status)
  if (status === 'signedIn') return <Navigate to="/" replace />
  return <>{children}</>
}

// Der Router wird erst erzeugt, nachdem initAuth() ggf. Tokens aus einem E-Mail-Link
// aus der URL entfernt hat – sonst würde er die alte Adresse übernehmen.
const routes = [
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'training', element: <TrainingPage /> },
      { path: 'feed', element: <FeedPage /> },
      { path: 'feed/freunde', element: <FriendsPage /> },
      { path: 'verlauf', element: <HistoryPage /> },
      { path: 'verlauf/:workoutId', element: <WorkoutDetailPage /> },
      { path: 'fortschritt', element: <ProgressPage /> },
      { path: 'fortschritt/:exerciseId', element: <ExerciseProgressPage /> },
      { path: 'profil', element: <ProfilePage /> },
      { path: 'profil/uebungen', element: <MyExercisesPage /> },
    ],
  },
  { path: '/login', element: <GuestOnly><LoginPage /></GuestOnly> },
  { path: '/registrieren', element: <GuestOnly><RegisterPage /></GuestOnly> },
  { path: '/passwort-vergessen', element: <ForgotPasswordPage /> },
  { path: '/passwort-neu', element: <NewPasswordPage /> },
  { path: '/freund/:code', element: <InvitePage /> },
  { path: '*', element: <Navigate to="/" replace /> },
]

function AppRouter() {
  const [router] = useState(() => createHashRouter(routes))
  return <RouterProvider router={router} />
}

function Splash() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      >
        <Logo className="size-20 rounded-[22px] shadow-float" />
      </motion.div>
    </div>
  )
}

function ConfigMissing() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6">
      <Logo className="size-16 rounded-[18px]" />
      <h1 className="mt-6 text-[28px] font-bold tracking-tight">Verbindung fehlt</h1>
      <p className="mt-3 text-[16px] leading-relaxed text-fg-2">
        Die App kennt die Adresse deiner Supabase-Datenbank noch nicht. Trage <code>VITE_SUPABASE_URL</code> und{' '}
        <code>VITE_SUPABASE_ANON_KEY</code> in <code>.env.local</code> (lokal) bzw. als GitHub-Secrets ein – siehe
        SETUP.md.
      </p>
    </div>
  )
}

export default function App() {
  const status = useAuth((s) => s.status)
  if (!supabaseConfigured) return <ConfigMissing />
  if (status === 'loading') return <Splash />
  return <AppRouter />
}
