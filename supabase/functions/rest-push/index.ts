/**
 * Edge Function „rest-push“: schickt „Pause vorbei“ an die Geräte eines Nutzers.
 *
 * Aufgerufen wird sie nur von der Datenbank (Cron-Job, siehe schema.sql
 * Abschnitt 8) – mit einem Einmal-Token im Body. Die Function tauscht den
 * Token über claim_rest_push gegen die Geräteadressen. Ohne gültigen Token
 * passiert nichts, deshalb braucht sie weder JWT-Prüfung noch service_role-Key:
 * Sie ruft die Datenbank mit dem öffentlichen (anon/publishable) Schlüssel auf.
 *
 * Secrets (supabase secrets set …): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
 */
import { sendWebPush, type PushTarget, type VapidKeys } from '../_shared/webpush.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const API_KEY = Deno.env.get('SB_PUBLISHABLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY') || ''
const VAPID: VapidKeys = {
  publicKey: Deno.env.get('VAPID_PUBLIC_KEY') ?? '',
  privateKey: Deno.env.get('VAPID_PRIVATE_KEY') ?? '',
  subject: Deno.env.get('VAPID_SUBJECT') || 'mailto:satzbuch@example.com',
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const PAYLOAD = JSON.stringify({
  title: 'Pause vorbei',
  body: 'Auf zum nächsten Satz! 💪',
  tag: 'satzbuch-rest',
  url: '#/training',
})

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })

function rpc(name: string, args: Record<string, unknown>) {
  return fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Nur POST' }, 405)
  if (!SUPABASE_URL || !API_KEY || !VAPID.publicKey || !VAPID.privateKey) {
    console.error('rest-push: Konfiguration unvollständig (SUPABASE_URL, Schlüssel oder VAPID fehlt)')
    return json({ error: 'Konfiguration unvollständig' }, 500)
  }

  // { token } = Pausenende, { note } = Feed-Mitteilung (Like, Kommentar, neuer Freund)
  let body: { token?: unknown; note?: unknown } = {}
  try {
    body = (await req.json()) ?? {}
  } catch {
    /* ungültiger Body */
  }
  const isNote = typeof body.note === 'string'
  const token = isNote ? body.note : body.token
  if (typeof token !== 'string' || !UUID.test(token)) return json({ error: 'Token fehlt' }, 400)

  const claim = await rpc(isNote ? 'claim_notification' : 'claim_rest_push', { p_token: token })
  if (!claim.ok) {
    console.error('rest-push: claim fehlgeschlagen', claim.status, await claim.text())
    return json({ error: 'Datenbank nicht erreichbar' }, 502)
  }
  const targets = (await claim.json()) as (PushTarget & { title?: string; body?: string; url?: string })[]

  let sent = 0
  let removed = 0
  await Promise.all(
    targets.map(async (target) => {
      try {
        // Kein Topic-Header: Apple lehnt ihn ab (BadWebPushTopic)
        const payload = isNote
          ? JSON.stringify({ title: target.title, body: target.body, tag: 'satzbuch-social', url: target.url })
          : PAYLOAD
        const res = await sendWebPush(target, payload, VAPID, isNote ? { ttl: 3600, urgency: 'normal' } : { ttl: 120, urgency: 'high' })
        const detail = await res.text()
        if (res.ok) sent++
        else if (res.status === 404 || res.status === 410) {
          // Gerät gibt es nicht mehr (App gelöscht, Mitteilungen deaktiviert)
          removed++
          await (await rpc('drop_push_subscription', { p_token: token, p_endpoint: target.endpoint })).text()
        } else {
          console.error('rest-push: Push-Dienst lehnt ab', res.status, new URL(target.endpoint).host, detail.slice(0, 300))
        }
      } catch (e) {
        console.error('rest-push: Fehler beim Senden', e instanceof Error ? e.message : e)
      }
    }),
  )

  return json({ sent, removed, devices: targets.length })
})
