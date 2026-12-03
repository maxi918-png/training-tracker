#!/usr/bin/env node
/**
 * Ende-zu-Ende-Test der Push-Mitteilungen gegen die lokale Supabase:
 * App → schedule_rest_push → Cron-Job → Edge Function → (verschlüsselte) Nachricht.
 *
 * Statt Apple/Google empfängt ein kleiner Testserver auf diesem Rechner die
 * Nachrichten, entschlüsselt sie wie ein iPhone und prüft die VAPID-Signatur.
 *
 * Voraussetzungen:
 *   npx supabase start
 *   npx supabase functions serve rest-push --env-file supabase/functions/.env --no-verify-jwt
 * Aufruf:  npm run test:push
 */
import { execFileSync } from 'node:child_process'
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, randomUUID, verify } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createClient } from '@supabase/supabase-js'

const readEnv = (file) =>
  Object.fromEntries(
    readFileSync(new URL(file, import.meta.url), 'utf8')
      .split('\n')
      .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
      .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
  )

const env = readEnv('../.env.local')
const fnEnv = readEnv('../supabase/functions/.env')
const url = env.VITE_SUPABASE_URL
const key = env.VITE_SUPABASE_ANON_KEY
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url)) {
  console.error('Abbruch: Der Test läuft nur gegen eine lokale Supabase.')
  process.exit(1)
}

const DB_CONTAINER = 'supabase_db_training_tracker'
const FUNCTION_URL_FROM_DB = 'http://supabase_kong_training_tracker:8000/functions/v1/rest-push'
const lit = (v) => `'${String(v).replace(/'/g, "''")}'`
const sql = (query) =>
  execFileSync('docker', ['exec', '-i', DB_CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres', '-Atq', '-v', 'ON_ERROR_STOP=1'], {
    input: query,
  })
    .toString()
    .trim()

let passed = 0
let failed = 0
function check(name, ok, detail = '') {
  if (ok) {
    passed++
    console.log(`  ✓ ${name}`)
  } else {
    failed++
    console.log(`  ✗ ${name}${detail ? `  → ${detail}` : ''}`)
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b64url = (b) => Buffer.from(b).toString('base64url')

/* ---------- Empfänger, der sich wie ein Push-Dienst verhält ---------- */
const received = []
const server = createServer((req, res) => {
  const chunks = []
  req.on('data', (c) => chunks.push(c))
  req.on('end', () => {
    received.push({ path: req.url, headers: req.headers, body: Buffer.concat(chunks), at: Date.now() })
    // /gone/… simuliert ein gelöschtes Gerät
    res.writeHead(req.url.startsWith('/gone/') ? 410 : 201).end()
  })
})
await new Promise((r) => server.listen(0, '0.0.0.0', r))
const port = server.address().port
const origin = `http://host.docker.internal:${port}`

function device(kind) {
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  const auth = randomBytes(16)
  return { ecdh, auth, endpoint: `${origin}/${kind}/${randomUUID()}`, p256dh: b64url(ecdh.getPublicKey()), authB64: b64url(auth) }
}

function decrypt(body, dev) {
  const salt = body.subarray(0, 16)
  const idlen = body[20]
  const keyid = body.subarray(21, 21 + idlen)
  const ct = body.subarray(21 + idlen)
  const shared = dev.ecdh.computeSecret(keyid)
  const ikm = Buffer.from(
    hkdfSync('sha256', shared, dev.auth, Buffer.concat([Buffer.from('WebPush: info\0'), dev.ecdh.getPublicKey(), keyid]), 32),
  )
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16))
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12))
  const d = createDecipheriv('aes-128-gcm', cek, nonce)
  d.setAuthTag(ct.subarray(ct.length - 16))
  const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()])
  return JSON.parse(plain.subarray(0, plain.length - 1).toString('utf8'))
}

function checkVapid(header) {
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header ?? '')
  if (!m) return 'Header fehlt oder hat falsches Format'
  const [, h, c, sig, k] = m
  if (k !== fnEnv.VAPID_PUBLIC_KEY) return 'falscher öffentlicher Schlüssel'
  const claims = JSON.parse(Buffer.from(c, 'base64url').toString())
  if (claims.aud !== origin) return `aud=${claims.aud}`
  if (claims.sub !== fnEnv.VAPID_SUBJECT) return `sub=${claims.sub}`
  if (!(claims.exp > Date.now() / 1000 && claims.exp <= Date.now() / 1000 + 24 * 3600)) return `exp=${claims.exp}`
  const pub = Buffer.from(k, 'base64url')
  const keyObj = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64url(pub.subarray(1, 33)), y: b64url(pub.subarray(33)) }, format: 'jwk' })
  return verify('sha256', Buffer.from(`${h}.${c}`), { key: keyObj, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url'))
    ? null
    : 'Signatur ungültig'
}

async function waitFor(pred, ms) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (pred()) return true
    await sleep(250)
  }
  return pred()
}

async function signUp(name) {
  const c = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await c.auth.signUp({
    email: `push-${name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`,
    password: `Test-${randomUUID()}`,
  })
  if (error || !data.session) throw new Error(`Registrierung fehlgeschlagen: ${error?.message}`)
  return { c, id: data.user.id }
}

/* ---------- Vorbereitung ---------- */
console.log(`\nPush-Test gegen ${url} (Empfänger auf Port ${port})\n`)

const fnCheck = await fetch(`${url}/functions/v1/rest-push`, { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } }).catch(
  () => null,
)
if (!fnCheck || fnCheck.status !== 400) {
  console.error('Die Edge Function läuft nicht. Starte sie mit:\n  npx supabase functions serve rest-push --env-file supabase/functions/.env --no-verify-jwt')
  server.close()
  process.exit(1)
}

const previousUrl = sql(`select value from private.settings where key = 'rest_push_url'`)
sql(
  `insert into private.settings (key, value) values ('rest_push_url', ${lit(FUNCTION_URL_FROM_DB)}) on conflict (key) do update set value = excluded.value`,
)

const U = await signUp('u')
const V = await signUp('v')
const ok = device('ok')
const gone = device('gone')
// Testgeräte direkt eintragen – save_push_subscription lässt nur echte Push-Dienste zu
for (const d of [ok, gone]) {
  sql(
    `insert into private.push_subscriptions (endpoint, user_id, p256dh, auth) values (${lit(d.endpoint)}, ${lit(U.id)}, ${lit(d.p256dh)}, ${lit(d.authB64)})`,
  )
}

try {
  /* ---------- 1. Pause läuft ab → Mitteilung ---------- */
  console.log('Pause läuft ab')
  const t0 = Date.now()
  const sched = await U.c.rpc('schedule_rest_push', { p_seconds: 2 })
  check('schedule_rest_push(2) klappt', !sched.error, sched.error?.message)
  const token = sql(`select token from private.rest_timers where user_id = ${lit(U.id)}`)
  check('Vor Ablauf: Token lässt sich nicht einlösen', ((await U.c.rpc('claim_rest_push', { p_token: token })).data ?? []).length === 0)

  const arrived = await waitFor(() => received.length >= 2, 20_000)
  check('Beide Geräte bekommen eine Nachricht', arrived, `empfangen: ${received.length}`)
  const msg = received.find((r) => r.path.startsWith('/ok/'))
  if (msg) {
    const delay = (msg.at - t0) / 1000
    check(`Ankunft nach ${delay.toFixed(1)} s (Pause 2 s + max. 5 s Cron)`, delay >= 1.5 && delay < 9.5)
    let payload = null
    try {
      payload = decrypt(msg.body, ok)
    } catch (e) {
      payload = { error: String(e) }
    }
    check('Nachricht lässt sich wie auf dem Gerät entschlüsseln', payload?.title === 'Pause vorbei', JSON.stringify(payload))
    check('Text und Ziel stimmen', payload?.body?.includes('nächsten Satz') && payload?.url === '#/training')
    check('Header: aes128gcm, TTL 120, Urgency high, kein Topic (Apple lehnt es ab)', msg.headers['content-encoding'] === 'aes128gcm' && msg.headers.ttl === '120' && msg.headers.urgency === 'high' && msg.headers.topic === undefined)
    const vapidError = checkVapid(msg.headers.authorization)
    check('VAPID-Signatur gültig, aud/sub/exp korrekt', vapidError === null, vapidError ?? '')
  }
  await sleep(1500)
  const left = sql(`select endpoint from private.push_subscriptions where user_id = ${lit(U.id)}`).split('\n').filter(Boolean)
  check('Gelöschtes Gerät (410) wird entfernt, das andere bleibt', left.length === 1 && left[0] === ok.endpoint, left.join(', '))
  check('Token ist danach verbraucht', ((await V.c.rpc('claim_rest_push', { p_token: token })).data ?? []).length === 0)

  /* ---------- 2. Pause übersprungen → keine Mitteilung ---------- */
  console.log('\nPause übersprungen')
  received.length = 0
  await U.c.rpc('schedule_rest_push', { p_seconds: 3 })
  const cancel = await U.c.rpc('cancel_rest_push')
  check('cancel_rest_push klappt', !cancel.error, cancel.error?.message)
  await sleep(10_000)
  check('Keine Mitteilung nach dem Abbrechen', received.length === 0, `empfangen: ${received.length}`)

  /* ---------- 3. Pause geändert → nur die neue zählt ---------- */
  console.log('\nPause geändert')
  received.length = 0
  await U.c.rpc('schedule_rest_push', { p_seconds: 60 })
  await U.c.rpc('schedule_rest_push', { p_seconds: 2 })
  check('Neue Pausenlänge gilt (Mitteilung nach ~2 s statt 60 s)', await waitFor(() => received.length >= 1, 15_000))
  await sleep(6000)
  check('Genau eine Mitteilung', received.length === 1, `empfangen: ${received.length}`)

  /* ---------- 4. Nutzer ohne Gerät ---------- */
  console.log('\nNutzer ohne Gerät')
  received.length = 0
  await V.c.rpc('schedule_rest_push', { p_seconds: 1 })
  await sleep(8000)
  check('Nichts wird verschickt', received.length === 0)
  check('Pause bleibt unversendet liegen (wird später aufgeräumt)', sql(`select dispatched_at is null from private.rest_timers where user_id = ${lit(V.id)}`) === 't')

  /* ---------- 5. Feed: Like löst Mitteilung aus ---------- */
  console.log('\nFeed-Mitteilung')
  received.length = 0
  const wId = randomUUID()
  const postId = randomUUID()
  sql(`insert into public.workouts (id, user_id, date) values (${lit(wId)}, ${lit(U.id)}, current_date)`)
  sql(
    `insert into public.posts (id, user_id, workout_id, activity_date, summary) values (${lit(postId)}, ${lit(U.id)}, ${lit(wId)}, current_date, '{"v":1,"type":"workout","title":"Beine"}')`,
  )
  sql(`insert into private.friendships (user_a, user_b) values (least(${lit(U.id)}::uuid, ${lit(V.id)}::uuid), greatest(${lit(U.id)}::uuid, ${lit(V.id)}::uuid))`)
  check('Freund V liked U’s Beitrag', (await V.c.rpc('set_like', { p_post: postId, p_liked: true })).data === 1)
  check('Mitteilung kommt beim Gerät an', await waitFor(() => received.some((r) => r.path.startsWith('/ok/')), 15_000))
  const note = received.find((r) => r.path.startsWith('/ok/'))
  if (note) {
    const p = decrypt(note.body, ok)
    check('Inhalt: „Neues Like“ mit Name, Titel und Link zum Beitrag', p.title === 'Neues Like' && p.body.includes('„Beine“') && p.url === `#/feed?beitrag=${postId}`, JSON.stringify(p))
  }
  received.length = 0
  await V.c.rpc('set_like', { p_post: postId, p_liked: false })
  await V.c.rpc('set_like', { p_post: postId, p_liked: true })
  await sleep(8000)
  check('Erneutes Liken schickt keine zweite Mitteilung', received.length === 0, `empfangen: ${received.length}`)
  sql(`update public.profiles set notify_social = false where id = ${lit(U.id)}`)
  await V.c.rpc('add_comment', { p_post: postId, p_body: 'Stark!' })
  await sleep(8000)
  check('Mitteilungen abgeschaltet → nichts kommt', received.length === 0, `empfangen: ${received.length}`)

  /* ---------- 6. Fremde dürfen nichts ---------- */
  console.log('\nZugriffsschutz')
  const anon = createClient(url, key, { auth: { persistSession: false } })
  check('Ohne Anmeldung keine Pause planbar', Boolean((await anon.rpc('schedule_rest_push', { p_seconds: 5 })).error))
  check('Ohne Anmeldung kein Gerät registrierbar', Boolean((await anon.rpc('save_push_subscription', { p_endpoint: 'https://web.push.apple.com/x', p_p256dh: ok.p256dh, p_auth: ok.authB64 })).error))
  check('Verteiler nicht per API aufrufbar', Boolean((await U.c.rpc('dispatch_rest_pushes')).error))
  check('Gerät eines anderen löschen geht nicht', !(await V.c.rpc('delete_push_subscription', { p_endpoint: ok.endpoint })).error && sql(`select count(*) from private.push_subscriptions where endpoint = ${lit(ok.endpoint)}`) === '1')
  check('Fremde Adresse als Push-Dienst abgelehnt', Boolean((await U.c.rpc('save_push_subscription', { p_endpoint: 'https://evil.example/collect', p_p256dh: ok.p256dh, p_auth: ok.authB64 })).error))
  check('Echter Apple-Endpunkt wird angenommen', !(await U.c.rpc('save_push_subscription', { p_endpoint: `https://web.push.apple.com/${randomUUID()}`, p_p256dh: ok.p256dh, p_auth: ok.authB64 })).error)
  check('Unsinnige Pausenlänge abgelehnt', Boolean((await U.c.rpc('schedule_rest_push', { p_seconds: 99999 })).error))
} finally {
  // Aufräumen (nur lokal): Testnutzer samt Geräten und Pausen löschen, Einstellung zurücksetzen
  sql(`delete from auth.users where id in (${lit(U.id)}, ${lit(V.id)})`)
  if (previousUrl) sql(`update private.settings set value = ${lit(previousUrl)} where key = 'rest_push_url'`)
  server.close()
}

console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen\n`)
process.exit(failed ? 1 : 0)
