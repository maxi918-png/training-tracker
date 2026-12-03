/*
 * Satzbuch – Push-Mitteilungen im Service Worker.
 * Wird vom generierten Service Worker per importScripts geladen (vite.config.ts).
 */

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  const title = data.title || 'Satzbuch'
  // iOS verlangt zu jeder Push-Nachricht eine sichtbare Mitteilung
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      tag: data.tag || 'satzbuch',
      renotify: true,
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      data: { url: data.url || '' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const hash = (event.notification.data && event.notification.data.url) || ''
  const target = new URL(hash, self.registration.scope).href
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = windows.find((c) => c.url.startsWith(self.registration.scope))
      if (open) {
        await open.focus()
        if (hash) open.postMessage({ type: 'satzbuch-open', url: hash })
        return
      }
      await self.clients.openWindow(target)
    })(),
  )
})
