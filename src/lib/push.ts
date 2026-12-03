/**
 * Push-Mitteilungen am Ende der Satzpause.
 *
 * Auf dem iPhone geht das nur in der App vom Home-Bildschirm (iOS 16.4+) und
 * erst, nachdem der Nutzer es per Tippen erlaubt hat. Die Geräteadresse
 * (Subscription) liegt in Supabase; der Server schickt die Mitteilung, auch
 * wenn das iPhone gesperrt ist.
 */
import { supabase } from './supabase'

/** Öffentlicher VAPID-Schlüssel – gehört zum privaten Schlüssel der Edge Function */
export const VAPID_PUBLIC_KEY = 'BJvc-P_LCYnswz6b2OiUIm4D8MRLmSbVQNXKXm-B9JiyLfWw3hfNNnfLI7y7NMdVEC4cBmoHRKtkqDLgZnotUqE'

export type PushState =
  /** Browser kann kein Web Push */
  | 'unsupported'
  /** iPhone/iPad im Safari-Tab: erst zum Home-Bildschirm hinzufügen */
  | 'install'
  /** in den Systemeinstellungen blockiert */
  | 'denied'
  | 'off'
  | 'on'

const flagKey = (uid: string) => `satzbuch-push:${uid}`

function readFlag(uid: string): boolean {
  try {
    return localStorage.getItem(flagKey(uid)) === '1'
  } catch {
    return false
  }
}

function writeFlag(uid: string, on: boolean) {
  try {
    if (on) localStorage.setItem(flagKey(uid), '1')
    else localStorage.removeItem(flagKey(uid))
  } catch {
    /* privates Fenster o. ä. */
  }
}

export function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

export function getPushState(uid: string | undefined): PushState {
  if (!pushSupported()) return isIos() && !isStandalone() ? 'install' : 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  return uid && Notification.permission === 'granted' && readFlag(uid) ? 'on' : 'off'
}

/** Mitteilungen für diesen Nutzer auf diesem Gerät aktiv? (für den Pausen-Timer) */
export const pushActive = (uid: string | undefined) => getPushState(uid) === 'on'

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const clean = input.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(clean + '==='.slice((clean.length + 3) % 4))
  const out = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.length) return false
  const view = new Uint8Array(a)
  return view.every((v, i) => v === b[i])
}

async function registration(timeoutMs = 8000): Promise<ServiceWorkerRegistration> {
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('Der Offline-Speicher der App ist noch nicht bereit. Lade die App einmal neu.')), timeoutMs),
  )
  return Promise.race([navigator.serviceWorker.ready, timeout])
}

/** Vorhandene Anmeldung beim Push-Dienst holen oder neu anlegen (passend zu unserem Schlüssel) */
async function ensureSubscription(reg: ServiceWorkerRegistration): Promise<PushSubscription> {
  const key = base64UrlToBytes(VAPID_PUBLIC_KEY)
  const existing = await reg.pushManager.getSubscription()
  if (existing && sameKey(existing.options.applicationServerKey, key)) return existing
  if (existing) await existing.unsubscribe().catch(() => false)
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
}

async function saveSubscription(sub: PushSubscription) {
  const json = sub.toJSON()
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: json.endpoint ?? sub.endpoint,
    p_p256dh: json.keys?.p256dh ?? '',
    p_auth: json.keys?.auth ?? '',
  })
  if (error) throw new Error(error.message)
}

/**
 * Mitteilungen einschalten. Muss direkt aus einem Tippen heraus aufgerufen
 * werden – iOS zeigt die Erlaubnis-Abfrage nur dann.
 */
export async function enablePush(uid: string): Promise<PushState> {
  // Erste Anweisung im Klick: Erlaubnis abfragen (kein await davor!)
  const permission = await Notification.requestPermission()
  if (permission === 'denied') return 'denied'
  if (permission !== 'granted') return 'off'
  const reg = await registration()
  const sub = await ensureSubscription(reg)
  await saveSubscription(sub)
  writeFlag(uid, true)
  return 'on'
}

export async function disablePush(uid: string): Promise<void> {
  writeFlag(uid, false)
  await supabase.rpc('cancel_rest_push')
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (sub) {
    await supabase.rpc('delete_push_subscription', { p_endpoint: sub.endpoint })
    await sub.unsubscribe().catch(() => false)
  }
}

/**
 * Beim App-Start: Anmeldung auffrischen (iOS erneuert sie gelegentlich) und
 * sicherstellen, dass das Gerät dem richtigen Konto zugeordnet ist.
 */
export async function refreshPush(uid: string): Promise<void> {
  if (!pushActive(uid) || !navigator.onLine) return
  try {
    const reg = await navigator.serviceWorker.getRegistration()
    if (!reg) return
    const sub = await ensureSubscription(reg)
    await saveSubscription(sub)
  } catch {
    // z. B. Erlaubnis in den Einstellungen entzogen – beim nächsten Mal neu einschalten
    if (Notification.permission !== 'granted') writeFlag(uid, false)
  }
}

/** Beim Abmelden: Gerät vom Konto lösen, damit keine Mitteilungen mehr kommen */
export async function detachPush(uid: string): Promise<void> {
  if (!pushSupported() || !readFlag(uid)) return
  try {
    await supabase.rpc('cancel_rest_push')
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = await reg?.pushManager.getSubscription()
    if (sub) await supabase.rpc('delete_push_subscription', { p_endpoint: sub.endpoint })
  } catch {
    /* offline – nicht schlimm */
  }
}

/** Test: in wenigen Sekunden eine Mitteilung schicken lassen */
export async function sendTestPush(seconds = 5): Promise<void> {
  const { error } = await supabase.rpc('schedule_rest_push', { p_seconds: seconds })
  if (error) throw new Error(error.message)
}
