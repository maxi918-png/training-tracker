import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Toaster } from './components/ui/Toaster'
import { installThemeSync } from './data/settings'
import { installSyncListeners } from './data/store'
import { initAuth } from './lib/auth'
import './index.css'

installThemeSync()
installSyncListeners()
void initAuth()

// Service Worker: App-Shell aus dem Cache laden, Updates automatisch im Hintergrund holen
if (import.meta.env.PROD) registerSW({ immediate: true })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
      <Toaster />
    </MotionConfig>
  </StrictMode>,
)
