/**
 * Hält den Server über den Pausen-Timer auf dem Laufenden, damit er am Ende
 * der Pause eine Mitteilung schicken kann – auch bei gesperrtem iPhone.
 *
 * - Pause startet/ändert sich → schedule_rest_push(verbleibende Sekunden)
 * - Pause übersprungen, beendet oder in der offenen App abgelaufen → cancel_rest_push
 *   (dann zeigt die App selbst „Pause vorbei“, eine zweite Mitteilung braucht es nicht)
 *
 * Nur wenn Mitteilungen auf diesem Gerät aktiv sind. Ohne Netz passiert nichts –
 * eine verspätete Mitteilung wäre schlimmer als keine.
 */
import { pushActive } from '../lib/push'
import { supabase } from '../lib/supabase'
import { useSession } from './session'
import { useData } from './store'

let running = false
let dirty = false

async function send() {
  const uid = useData.getState().userId
  if (!uid || !pushActive(uid) || !navigator.onLine) return
  const rest = useSession.getState().rest
  const seconds = rest ? Math.round((rest.endsAt - Date.now()) / 1000) : 0
  if (rest && seconds >= 3) await supabase.rpc('schedule_rest_push', { p_seconds: Math.min(seconds, 1800) })
  else await supabase.rpc('cancel_rest_push')
}

/** Immer den neuesten Stand senden; schnelle Änderungen (+15 s mehrfach) zusammenfassen */
function trigger() {
  dirty = true
  if (running) return
  running = true
  void (async () => {
    while (dirty) {
      dirty = false
      try {
        await send()
      } catch {
        /* Netzfehler – die App zeigt das Pausenende trotzdem selbst an */
      }
    }
    running = false
  })()
}

let installed = false

export function installRestPush() {
  if (installed) return
  installed = true
  useSession.subscribe((s, prev) => {
    if (s.rest !== prev.rest) trigger()
  })
}
