/**
 * Web Push ohne Zusatzpakete – nur mit WebCrypto und fetch, läuft daher
 * gleichermaßen in der Supabase Edge Function (Deno) und in Node (Tests).
 *
 *  - Verschlüsselung der Nachricht: RFC 8291 (aes128gcm, RFC 8188)
 *  - Absender-Nachweis gegenüber Apple/Google: VAPID, RFC 8292 (ES256-JWT)
 */

export interface PushTarget {
  endpoint: string
  /** öffentlicher Schlüssel des Geräts (base64url, 65 Byte) */
  p256dh: string
  /** Auth-Geheimnis des Geräts (base64url, 16 Byte) */
  auth: string
}

export interface VapidKeys {
  /** base64url, unkomprimierter P-256-Punkt (65 Byte) */
  publicKey: string
  /** base64url, privater Skalar d (32 Byte) */
  privateKey: string
  /** Kontakt für den Push-Dienst: https://… oder mailto:… */
  subject: string
}

export interface PushOptions {
  /** Sekunden, die der Push-Dienst die Nachricht höchstens aufhebt */
  ttl?: number
  urgency?: 'very-low' | 'low' | 'normal' | 'high'
  /** Nachrichten mit gleichem Topic ersetzen sich (nur [A-Za-z0-9_-], max. 32 Zeichen) */
  topic?: string
}

const enc = new TextEncoder()

export function b64urlEncode(bytes: Uint8Array): string {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function b64urlDecode(input: string): Uint8Array {
  const clean = input.replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(clean + '==='.slice((clean.length + 3) % 4))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let offset = 0
  for (const p of parts) {
    out.set(p, offset)
    offset += p.length
  }
  return out
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8)
  return new Uint8Array(bits)
}

/** Verschlüsselt die Nachricht für genau ein Gerät (ein Record, aes128gcm) */
export async function encryptPayload(target: Pick<PushTarget, 'p256dh' | 'auth'>, plaintext: Uint8Array): Promise<Uint8Array> {
  const uaPublic = b64urlDecode(target.p256dh)
  const authSecret = b64urlDecode(target.auth)
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error('Ungültiger Geräteschlüssel (p256dh)')
  if (authSecret.length !== 16) throw new Error('Ungültiges Auth-Geheimnis')
  if (plaintext.length > 3993) throw new Error('Nachricht zu lang für Web Push')

  // Einmal-Schlüsselpaar des Servers für diese Nachricht
  const local = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey))
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256))

  // RFC 8291, Abschnitt 3.4
  const ikm = await hkdf(authSecret, shared, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12)

  // Letzter (und einziger) Record: Klartext + Trennbyte 0x02, keine Polsterung
  const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, concat(plaintext, new Uint8Array([2]))),
  )

  // Kopf: salt (16) | Record-Größe (4) | Schlüssellänge (1) | Server-Schlüssel (65)
  const header = new Uint8Array(16 + 4 + 1 + asPublic.length)
  header.set(salt, 0)
  new DataView(header.buffer).setUint32(16, 4096, false)
  header[20] = asPublic.length
  header.set(asPublic, 21)
  return concat(header, ciphertext)
}

/** Authorization-Header nach VAPID (RFC 8292) für den Push-Dienst des Endpunkts */
export async function vapidAuthorization(endpoint: string, vapid: VapidKeys, now = Date.now()): Promise<string> {
  const pub = b64urlDecode(vapid.publicKey)
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('Ungültiger öffentlicher VAPID-Schlüssel')
  const jwk: JsonWebKey = {
    kty: 'EC',
    crv: 'P-256',
    x: b64urlEncode(pub.slice(1, 33)),
    y: b64urlEncode(pub.slice(33, 65)),
    d: vapid.privateKey.replace(/=+$/, ''),
    ext: true,
  }
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const header = b64urlEncode(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = b64urlEncode(
    enc.encode(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        // höchstens 24 h erlaubt – eine Stunde reicht, der Token wird pro Nachricht neu erstellt
        exp: Math.floor(now / 1000) + 60 * 60,
        sub: vapid.subject,
      }),
    ),
  )
  const unsigned = `${header}.${claims}`
  // WebCrypto liefert die Signatur direkt im JWS-Format (r||s, 64 Byte)
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned)))
  return `vapid t=${unsigned}.${b64urlEncode(signature)}, k=${b64urlEncode(pub)}`
}

/** Schickt eine verschlüsselte Nachricht an ein Gerät. 201 = angenommen, 404/410 = Gerät gibt es nicht mehr. */
export async function sendWebPush(target: PushTarget, payload: string, vapid: VapidKeys, options: PushOptions = {}): Promise<Response> {
  const body = await encryptPayload(target, enc.encode(payload))
  const headers: Record<string, string> = {
    Authorization: await vapidAuthorization(target.endpoint, vapid),
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: String(options.ttl ?? 60),
    Urgency: options.urgency ?? 'normal',
  }
  if (options.topic) headers.Topic = options.topic
  return fetch(target.endpoint, { method: 'POST', headers, body })
}
