import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Toaster } from './components/ui/Toaster'
import { installRestPush } from './data/restPush'
import { installPostSync } from './data/postSync'
import { installFeedRefresh } from './data/feedRefresh'
import { installThemeSync } from './data/settings'
import { installSyncListeners } from './data/store'
import { initAuth } from './lib/auth'
import './index.css'

installThemeSync()

// Nach einem Update auf GitHub Pages gibt es die Dateien der alten Version nicht mehr.
// Will eine noch geöffnete alte Version eine davon nachladen, einmal neu laden –
// dann läuft die neue Version (höchstens alle 10 Sekunden, damit es keine Schleife gibt).
window.addEventListener('vite:preloadError', (event) => {
  try {
    const key = 'satzbuch-reload-after-update'
    if (Date.now() - Number(sessionStorage.getItem(key) ?? 0) < 10_000) return
    sessionStorage.setItem(key, String(Date.now()))
  } catch {
    /* ohne sessionStorage trotzdem neu laden */
  }
  event.preventDefault()
  window.location.reload()
})
installSyncListeners()
installRestPush()
installPostSync()
installFeedRefresh()
void initAuth()

// Service Worker: App-Shell aus dem Cache laden, Updates automatisch im Hintergrund holen.
// Das iPhone hält Home-Bildschirm-Apps oft lange im Hintergrund – deshalb auch beim
// Zurückwechseln in die App nach einer neuen Version schauen (höchstens alle 10 Minuten).
if (import.meta.env.PROD) {
  registerSW({
    immediate: true,
    onRegisteredSW(_url, reg) {
      if (!reg) return
      let lastCheck = Date.now()
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || !navigator.onLine) return
        if (Date.now() - lastCheck < 10 * 60_000) return
        lastCheck = Date.now()
        void reg.update().catch(() => undefined)
      })
    },
  })
}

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
