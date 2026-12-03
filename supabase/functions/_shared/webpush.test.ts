/**
 * Prüft die Web-Push-Verschlüsselung gegen eine unabhängige Entschlüsselung
 * mit node:crypto – so wie sie ein Browser/iPhone beim Empfang durchführt.
 */
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify, type ECDH } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { b64urlDecode, b64urlEncode, encryptPayload, vapidAuthorization } from './webpush'

/** Entschlüsseln wie der Empfänger (RFC 8291 / RFC 8188) */
function decrypt(body: Uint8Array, ua: ECDH, auth: Buffer) {
  const buf = Buffer.from(body)
  const salt = buf.subarray(0, 16)
  const rs = buf.readUInt32BE(16)
  const idlen = buf[20]
  const keyid = buf.subarray(21, 21 + idlen)
  const ct = buf.subarray(21 + idlen)
  const shared = ua.computeSecret(keyid)
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), keyid])
  const ikm = Buffer.from(hkdfSync('sha256', shared, auth, info, 32))
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16))
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12))
  const decipher = createDecipheriv('aes-128-gcm', cek, nonce)
  decipher.setAuthTag(ct.subarray(ct.length - 16))
  const plain = Buffer.concat([decipher.update(ct.subarray(0, ct.length - 16)), decipher.final()])
  return { plain, rs, idlen }
}

function newDevice() {
  const ua = createECDH('prime256v1')
  ua.generateKeys()
  const auth = randomBytes(16)
  return { ua, auth, target: { p256dh: b64urlEncode(ua.getPublicKey()), auth: b64urlEncode(auth) } }
}

async function newVapid() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
  return { publicKey: b64urlEncode(raw), privateKey: jwk.d!, subject: 'https://example.org/satzbuch/' }
}

describe('Web Push', () => {
  it('base64url hin und zurück, mit und ohne Polsterung', () => {
    for (let n = 0; n < 40; n++) {
      const bytes = randomBytes(n)
      const s = b64urlEncode(bytes)
      expect(s).not.toMatch(/[+/=]/)
      expect(Buffer.from(b64urlDecode(s))).toEqual(bytes)
      expect(Buffer.from(b64urlDecode(bytes.toString('base64')))).toEqual(bytes)
    }
  })

  it('verschlüsselt so, dass das Gerät die Nachricht lesen kann', async () => {
    const { ua, auth, target } = newDevice()
    const text = JSON.stringify({ title: 'Pause vorbei', body: 'Auf zum nächsten Satz! 💪' })
    const body = await encryptPayload(target, new TextEncoder().encode(text))
    const { plain, rs, idlen } = decrypt(body, ua, auth)
    expect(rs).toBe(4096)
    expect(idlen).toBe(65)
    // letztes Byte ist das Trennzeichen des letzten Records
    expect(plain[plain.length - 1]).toBe(2)
    expect(plain.subarray(0, plain.length - 1).toString('utf8')).toBe(text)
  })

  it('jede Nachricht hat eigenes Salt und eigenen Server-Schlüssel', async () => {
    const { target } = newDevice()
    const msg = new TextEncoder().encode('x')
    const a = Buffer.from(await encryptPayload(target, msg))
    const b = Buffer.from(await encryptPayload(target, msg))
    expect(a.subarray(0, 16).equals(b.subarray(0, 16))).toBe(false)
    expect(a.subarray(21, 86).equals(b.subarray(21, 86))).toBe(false)
  })

  it('lehnt kaputte Geräteschlüssel ab', async () => {
    await expect(encryptPayload({ p256dh: 'abc', auth: b64urlEncode(randomBytes(16)) }, new Uint8Array([1]))).rejects.toThrow()
    const { target } = newDevice()
    await expect(encryptPayload({ ...target, auth: 'abc' }, new Uint8Array([1]))).rejects.toThrow()
  })

  it('VAPID-Header ist gültig signiert und richtig adressiert', async () => {
    const vapid = await newVapid()
    const now = Date.UTC(2026, 11, 2, 12, 0, 0)
    const header = await vapidAuthorization('https://web.push.apple.com/QGuQyavXutnMH', vapid, now)
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header)
    expect(m).not.toBeNull()
    const [, h, c, sig, k] = m!
    expect(k).toBe(vapid.publicKey)
    expect(JSON.parse(Buffer.from(b64urlDecode(h)).toString())).toEqual({ typ: 'JWT', alg: 'ES256' })
    const claims = JSON.parse(Buffer.from(b64urlDecode(c)).toString())
    expect(claims.aud).toBe('https://web.push.apple.com')
    expect(claims.sub).toBe(vapid.subject)
    expect(claims.exp).toBe(now / 1000 + 3600)

    const pub = b64urlDecode(vapid.publicKey)
    const key = createPublicKey({
      key: { kty: 'EC', crv: 'P-256', x: b64urlEncode(pub.slice(1, 33)), y: b64urlEncode(pub.slice(33)) },
      format: 'jwk',
    })
    const signature = Buffer.from(b64urlDecode(sig))
    expect(signature.length).toBe(64)
    expect(verify('sha256', Buffer.from(`${h}.${c}`), { key, dsaEncoding: 'ieee-p1363' }, signature)).toBe(true)
  })
})
