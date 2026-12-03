#!/usr/bin/env node
/**
 * Erzeugt ein VAPID-Schlüsselpaar für die Push-Mitteilungen.
 *
 *   node scripts/generate-vapid.mjs > supabase/functions/.env
 *
 * - VAPID_PUBLIC_KEY kommt zusätzlich in src/lib/push.ts (öffentlich, darf ins Repo)
 * - VAPID_PRIVATE_KEY ist geheim: nur in supabase/functions/.env (wird nicht
 *   committet) und als Secret der Edge Function bei Supabase
 *
 * Neue Schlüssel machen alle bestehenden Geräte-Anmeldungen ungültig – jeder
 * müsste die Mitteilungen dann im Profil neu aktivieren.
 */
const subject = process.argv[2] || 'mailto:satzbuch@example.com'

const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
const b64url = (bytes) => Buffer.from(bytes).toString('base64url')

console.log(`# Push-Mitteilungen (geheim – nicht committen)`)
console.log(`VAPID_PUBLIC_KEY=${b64url(raw)}`)
console.log(`VAPID_PRIVATE_KEY=${jwk.d}`)
console.log(`VAPID_SUBJECT=${subject}`)
