/**
 * Hält Aktivität (für den roten Punkt am Feed-Tab) aktuell und öffnet Beiträge,
 * wenn eine Mitteilung in der bereits offenen App angetippt wird.
 */
import { useAuth } from '../lib/auth'
import { loadActivity, resetFeed } from './feed'

let installed = false
let last = 0

function refresh() {
  const uid = useAuth.getState().session?.user.id
  if (!uid || !navigator.onLine) return
  if (Date.now() - last < 60_000) return
  last = Date.now()
  void loadActivity(uid)
}

export function installFeedRefresh() {
  if (installed) return
  installed = true
  useAuth.subscribe((s, prev) => {
    if (s.session?.user.id !== prev.session?.user.id) {
      resetFeed()
      last = 0
      if (s.session) setTimeout(refresh, 2500)
    }
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh()
  })
  navigator.serviceWorker?.addEventListener('message', (e: MessageEvent) => {
    const data = e.data as { type?: string; url?: string } | null
    if (data?.type === 'satzbuch-open' && typeof data.url === 'string' && data.url.startsWith('#/')) {
      window.location.hash = data.url
    }
  })
}
