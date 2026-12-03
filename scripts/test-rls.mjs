#!/usr/bin/env node
/**
 * Prüft die Row-Level-Security-Regeln über die echte Supabase-API.
 *
 * Legt zwei Testnutzer an (A und B) und versucht dann als B auf jedem
 * denkbaren Weg, Daten von A zu lesen, zu ändern oder zu löschen.
 *
 * Standardmäßig nur gegen eine lokale Supabase (npx supabase start).
 * Aufruf:  npm run test:rls
 */
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n')
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
const url = env.VITE_SUPABASE_URL
const key = env.VITE_SUPABASE_ANON_KEY
if (!url || !key) throw new Error('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY fehlen in .env.local')
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url) && !process.argv.includes('--allow-remote')) {
  console.error('Abbruch: Das Skript legt Testnutzer an und läuft deshalb nur gegen eine lokale Supabase.')
  process.exit(1)
}

const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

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
const denied = (res) => Boolean(res.error) || (Array.isArray(res.data) && res.data.length === 0)

async function signUp(name) {
  const c = client()
  const email = `rls-${name.toLowerCase()}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`
  const { data, error } = await c.auth.signUp({
    email,
    password: `Test-${randomUUID()}`,
    options: { data: { display_name: `Test ${name}` } },
  })
  if (error || !data.session) throw new Error(`Registrierung ${name} fehlgeschlagen: ${error?.message ?? 'keine Session (E-Mail-Bestätigung aktiv?)'}`)
  return { c, id: data.user.id }
}

const now = () => new Date().toISOString()

console.log(`\nRLS-Test gegen ${url}\n`)

const A = await signUp('A')
const B = await signUp('B')
const anon = client()

// ---------- Ausgangsdaten von A ----------
const { data: globals } = await A.c.from('exercises').select('id,name').is('owner_id', null)
const globalEx = globals[0]
const exA = { id: randomUUID(), name: 'Geheimübung A', muscle_group: 'Arme', is_bodyweight: false, owner_id: A.id }
const wA = { id: randomUUID(), user_id: A.id, date: '2025-11-01', notes: 'A privat', started_at: now(), finished_at: null }
const sA = { id: randomUUID(), workout_id: wA.id, user_id: A.id, exercise_id: globalEx.id, set_number: 1, weight_kg: 100, reps: 5 }
const sA2 = { id: randomUUID(), workout_id: wA.id, user_id: A.id, exercise_id: exA.id, set_number: 1, weight_kg: 20, reps: 10 }

console.log('Vorbereitung (Nutzer A legt Daten an)')
check('A: eigene Übung anlegen', !(await A.c.from('exercises').insert(exA)).error)
check('A: Training anlegen', !(await A.c.from('workouts').insert(wA)).error)
check('A: Satz mit globaler Übung', !(await A.c.from('workout_sets').insert(sA)).error)
check('A: Satz mit eigener Übung', !(await A.c.from('workout_sets').insert(sA2)).error)
check('A: Upsert (Offline-Wiederholung) ist idempotent', !(await A.c.from('workout_sets').upsert(sA, { onConflict: 'id' })).error)
const profA = await A.c.from('profiles').select('*')
check('Profil per Trigger angelegt, Anzeigename übernommen', profA.data?.length === 1 && profA.data[0].display_name === 'Test A')

// ---------- Nicht angemeldet ----------
console.log('\nNicht angemeldet (anon)')
for (const t of ['profiles', 'exercises', 'workouts', 'workout_sets']) {
  const r = await anon.from(t).select('*').limit(5)
  check(`anon liest nichts aus ${t}`, denied(r), JSON.stringify(r.data ?? r.error))
}
check('anon kann kein Training anlegen', Boolean((await anon.from('workouts').insert({ ...wA, id: randomUUID() })).error))

// ---------- Lesen als B ----------
console.log('\nNutzer B liest')
const bw = await B.c.from('workouts').select('*')
check('B sieht keine Trainings von A', !bw.error && bw.data.every((w) => w.user_id === B.id))
const bs = await B.c.from('workout_sets').select('*')
check('B sieht keine Sätze von A', !bs.error && bs.data.every((s) => s.user_id === B.id))
const be = await B.c.from('exercises').select('*')
check('B sieht A’s eigene Übung nicht', !be.error && !be.data.some((e) => e.id === exA.id))
check('B sieht die globalen Übungen', !be.error && be.data.filter((e) => e.owner_id === null).length >= 30)
const bp = await B.c.from('profiles').select('*')
check('B sieht nur das eigene Profil', !bp.error && bp.data.length === 1 && bp.data[0].id === B.id)
check('B findet A’s Training auch nicht per ID', denied(await B.c.from('workouts').select('*').eq('id', wA.id)))

// ---------- Ändern / Löschen als B ----------
console.log('\nNutzer B versucht, Daten von A zu ändern')
await B.c.from('workouts').update({ notes: 'gehackt' }).eq('id', wA.id)
await B.c.from('workouts').delete().eq('id', wA.id)
await B.c.from('workout_sets').update({ weight_kg: 1 }).eq('id', sA.id)
await B.c.from('workout_sets').delete().eq('id', sA.id)
await B.c.from('exercises').update({ name: 'gehackt' }).eq('id', exA.id)
await B.c.from('exercises').update({ name: 'gehackt' }).eq('id', globalEx.id)
await B.c.from('exercises').delete().eq('id', globalEx.id)
await B.c.from('profiles').update({ display_name: 'gehackt' }).eq('id', A.id)

const wB = { id: randomUUID(), user_id: B.id, date: '2025-11-02', notes: null, started_at: now(), finished_at: null }
check('B: eigenes Training anlegen klappt', !(await B.c.from('workouts').insert(wB)).error)

check('B: Upsert überschreibt A’s Training nicht', Boolean((await B.c.from('workouts').upsert({ ...wA, user_id: B.id, notes: 'gehackt' })).error))
check('B: Upsert überschreibt A’s Satz nicht', Boolean((await B.c.from('workout_sets').upsert({ ...sA, user_id: B.id, workout_id: wB.id, weight_kg: 1 })).error))
check('B: Training mit user_id von A anlegen scheitert', Boolean((await B.c.from('workouts').insert({ ...wB, id: randomUUID(), user_id: A.id })).error))
check('B: Satz in A’s Training (als B) scheitert', Boolean((await B.c.from('workout_sets').insert({ ...sA, id: randomUUID(), user_id: B.id })).error))
check('B: Satz in A’s Training (als A ausgegeben) scheitert', Boolean((await B.c.from('workout_sets').insert({ ...sA, id: randomUUID() })).error))
check('B: Satz mit A’s privater Übung scheitert', Boolean((await B.c.from('workout_sets').insert({ id: randomUUID(), workout_id: wB.id, user_id: B.id, exercise_id: exA.id, set_number: 1, weight_kg: 10, reps: 5 })).error))
check('B: globale Übung anlegen scheitert', Boolean((await B.c.from('exercises').insert({ name: 'Fake global', muscle_group: 'Core', owner_id: null })).error))
check('B: Übung im Namen von A anlegen scheitert', Boolean((await B.c.from('exercises').insert({ name: 'Fake A', muscle_group: 'Core', owner_id: A.id })).error))
check('B: Profil anlegen scheitert', Boolean((await B.c.from('profiles').insert({ id: randomUUID(), display_name: 'x' })).error))
check('B: Trigger-Funktion nicht per API aufrufbar', Boolean((await B.c.rpc('handle_new_user')).error))

const sB = { id: randomUUID(), workout_id: wB.id, user_id: B.id, exercise_id: globalEx.id, set_number: 1, weight_kg: 50, reps: 8 }
check('B: eigenen Satz anlegen klappt', !(await B.c.from('workout_sets').insert(sB)).error)
check('B: eigenen Satz in A’s Training verschieben scheitert', Boolean((await B.c.from('workout_sets').update({ workout_id: wA.id }).eq('id', sB.id)).error))
check('B: eigenen Satz A zuschieben scheitert', Boolean((await B.c.from('workout_sets').update({ user_id: A.id }).eq('id', sB.id)).error))
check('B: eigenes Training A zuschieben scheitert', Boolean((await B.c.from('workouts').update({ user_id: A.id }).eq('id', wB.id)).error))
const exB = { id: randomUUID(), name: 'Übung B', muscle_group: 'Core', is_bodyweight: true, owner_id: B.id }
check('B: eigene Übung anlegen klappt', !(await B.c.from('exercises').insert(exB)).error)
check('B: eigene Übung global machen scheitert', Boolean((await B.c.from('exercises').update({ owner_id: null }).eq('id', exB.id)).error))
check('B: Profil-ID ändern scheitert', Boolean((await B.c.from('profiles').update({ id: A.id }).eq('id', B.id)).error))

// ---------- A prüft, dass alles unverändert ist ----------
console.log('\nNutzer A prüft seine Daten')
const aw = (await A.c.from('workouts').select('*').eq('id', wA.id)).data?.[0]
check('A’s Training existiert und ist unverändert', aw?.notes === 'A privat' && aw?.user_id === A.id)
const as = (await A.c.from('workout_sets').select('*').eq('id', sA.id)).data?.[0]
check('A’s Satz existiert und ist unverändert', Number(as?.weight_kg) === 100 && as?.workout_id === wA.id)
const ae = (await A.c.from('exercises').select('*').eq('id', exA.id)).data?.[0]
check('A’s Übung ist unverändert', ae?.name === 'Geheimübung A')
const ge = (await A.c.from('exercises').select('*').eq('id', globalEx.id)).data?.[0]
check('Globale Übung ist unverändert', ge?.name === globalEx.name)
const ap = (await A.c.from('profiles').select('*')).data?.[0]
check('A’s Profil ist unverändert', ap?.display_name === 'Test A')
check('A sieht keine Sätze von B', ((await A.c.from('workout_sets').select('*')).data ?? []).every((s) => s.user_id === A.id))

// ---------- Profil-Erweiterungen (Update 12/2026) ----------
console.log('\nProfil: Pausenzeit, Körpergewicht, ausgeblendete Übungen')
const profileDefaults = (await A.c.from('profiles').select('rest_seconds,body_weight_kg,hidden_exercise_ids')).data?.[0]
check('Standardwerte: Pause 3:30, kein Körpergewicht, nichts ausgeblendet', profileDefaults?.rest_seconds === 210 && profileDefaults?.body_weight_kg === null && profileDefaults?.hidden_exercise_ids?.length === 0, JSON.stringify(profileDefaults))
check('A: eigene Einstellungen ändern klappt', !(await A.c.from('profiles').update({ rest_seconds: 180, body_weight_kg: 82.5, hidden_exercise_ids: [globalEx.id] }).eq('id', A.id)).error)
const pa = (await A.c.from('profiles').select('rest_seconds,body_weight_kg,hidden_exercise_ids')).data?.[0]
check('… und ist gespeichert', pa?.rest_seconds === 180 && Number(pa?.body_weight_kg) === 82.5 && pa?.hidden_exercise_ids?.[0] === globalEx.id)
check('Unsinnige Pausenzeit abgelehnt', Boolean((await A.c.from('profiles').update({ rest_seconds: 5000 }).eq('id', A.id)).error))
check('Unsinniges Körpergewicht abgelehnt', Boolean((await A.c.from('profiles').update({ body_weight_kg: 5 }).eq('id', A.id)).error))
check('B: A’s Körpergewicht ändern wirkt nicht', denied(await B.c.from('profiles').update({ body_weight_kg: 50 }).eq('id', A.id).select()))
check('B: A’s ausgeblendete Übungen nicht lesbar', ((await B.c.from('profiles').select('hidden_exercise_ids').eq('id', A.id)).data ?? []).length === 0)
check('Ausblenden ändert die globale Übung nicht', (await B.c.from('exercises').select('id').eq('id', globalEx.id)).data?.length === 1)

console.log('\nPush-Mitteilungen')
check('Geräte-Tabelle nicht über die API erreichbar', Boolean((await A.c.schema('private').from('push_subscriptions').select('*')).error))
check('Pausen-Tabelle nicht über die API erreichbar', Boolean((await B.c.schema('private').from('rest_timers').select('*')).error))
check('A: Pause planen klappt', !(await A.c.rpc('schedule_rest_push', { p_seconds: 60 })).error)
check('Anonym: Pause planen scheitert', Boolean((await anon.rpc('schedule_rest_push', { p_seconds: 60 })).error))
check('B: Verteiler-Funktion nicht aufrufbar', Boolean((await B.c.rpc('dispatch_rest_pushes')).error))
check('Erfundener Token liefert keine Geräte', ((await anon.rpc('claim_rest_push', { p_token: randomUUID() })).data ?? []).length === 0)
check('A: Pause abbrechen klappt', !(await A.c.rpc('cancel_rest_push')).error)

// ---------- Läufe (Update 12/2026) ----------
console.log('\nLäufe')
const runA = { id: randomUUID(), user_id: A.id, date: '2025-11-02', distance_m: 10200, duration_s: 3133, elevation_gain_m: 85, kind: 'easy', notes: 'A privat' }
check('A: Lauf anlegen klappt', !(await A.c.from('runs').insert(runA)).error)
check('A: Upsert (Offline-Wiederholung) ist idempotent', !(await A.c.from('runs').upsert(runA, { onConflict: 'id' })).error)
check('B sieht A’s Lauf nicht', ((await B.c.from('runs').select('*').eq('id', runA.id)).data ?? []).length === 0)
check('Anonym sieht keine Läufe', denied(await anon.from('runs').select('*')))
check('B: A’s Lauf ändern wirkt nicht', denied(await B.c.from('runs').update({ duration_s: 9999 }).eq('id', runA.id).select()))
check('B: A’s Lauf löschen wirkt nicht', denied(await B.c.from('runs').delete().eq('id', runA.id).select()))
check('B: Lauf im Namen von A anlegen scheitert', Boolean((await B.c.from('runs').insert({ ...runA, id: randomUUID() })).error))
check('B: A’s Lauf per Upsert überschreiben scheitert', Boolean((await B.c.from('runs').upsert({ ...runA, user_id: B.id, notes: 'gekapert' }, { onConflict: 'id' })).error))
const runB = { ...runA, id: randomUUID(), user_id: B.id, notes: null }
check('B: eigenen Lauf anlegen klappt', !(await B.c.from('runs').insert(runB)).error)
check('B: eigenen Lauf A zuschieben scheitert', Boolean((await B.c.from('runs').update({ user_id: A.id }).eq('id', runB.id)).error))
check('Unmögliche Pace abgelehnt (10 km in 5 min)', Boolean((await A.c.from('runs').insert({ ...runA, id: randomUUID(), duration_s: 300 })).error))
check('Unbekannte Lauf-Art abgelehnt', Boolean((await A.c.from('runs').insert({ ...runA, id: randomUUID(), kind: 'radfahren' })).error))
const ar = (await A.c.from('runs').select('*').eq('id', runA.id)).data?.[0]
check('A’s Lauf ist unverändert', ar?.duration_s === 3133 && ar?.notes === 'A privat' && ar?.user_id === A.id)
check('A: eigenen Lauf löschen klappt', !(await A.c.from('runs').delete().eq('id', runA.id)).error)

// ---------- Feed (Update 12/2026) ----------
console.log('\nFeed: Freunde, Beiträge, Likes, Kommentare')
const C = await signUp('C')
const postA = { id: randomUUID(), user_id: A.id, workout_id: wA.id, run_id: null, activity_date: wA.date, summary: { v: 1, type: 'workout', title: 'Geheimtraining' }, caption: 'nur für Freunde' }
check('A: eigenen Beitrag teilen klappt', !(await A.c.from('posts').insert(postA)).error)
check('B: Beitrag zu A’s Training anlegen scheitert', Boolean((await B.c.from('posts').insert({ ...postA, id: randomUUID(), user_id: B.id })).error))
check('B: Beiträge-Tabelle zeigt A’s Beitrag nicht', ((await B.c.from('posts').select('*').eq('id', postA.id)).data ?? []).length === 0)
check('Fremder (noch kein Freund) sieht A’s Beitrag nicht im Feed', ((await B.c.rpc('get_feed', {})).data ?? []).every((p) => p.id !== postA.id))
check('Fremder kann nicht liken', Boolean((await B.c.rpc('set_like', { p_post: postA.id, p_liked: true })).error))
check('Fremder kann nicht kommentieren', Boolean((await B.c.rpc('add_comment', { p_post: postA.id, p_body: 'hallo' })).error))
check('Fremder bekommt keine Likes/Kommentare', (await B.c.rpc('get_post_social', { p_post: postA.id })).data == null)
check('Freundschafts-Tabellen nicht über die API erreichbar', Boolean((await A.c.schema('private').from('friendships').select('*')).error))
check('Anonym: kein Feed', Boolean((await anon.rpc('get_feed', {})).error))
const codeA = (await A.c.rpc('my_friend_code')).data
check('A bekommt einen Freundes-Code', /^[A-HJ-NP-Z2-9]{8}$/.test(codeA ?? ''), String(codeA))
check('Eigenen Code einlösen scheitert', Boolean((await A.c.rpc('redeem_friend_code', { p_code: codeA })).error))
check('Falscher Code scheitert', Boolean((await B.c.rpc('redeem_friend_code', { p_code: 'AAAA-AAAA' })).error))
const prev = (await B.c.rpc('preview_friend_code', { p_code: codeA.toLowerCase().replace(/(.{4})/, '$1-') })).data?.[0]
check('Vorschau zeigt Namen (Code unabhängig von Schreibweise)', prev?.display_name === 'Test A' && prev?.own === false)
check('B: Code von A einlösen klappt', !(await B.c.rpc('redeem_friend_code', { p_code: codeA })).error)
const feedB = (await B.c.rpc('get_feed', {})).data ?? []
const seen = feedB.find((p) => p.id === postA.id)
check('Freund B sieht A’s Beitrag mit Autor und Beschreibung', seen?.author === 'Test A' && seen?.caption === 'nur für Freunde' && seen?.own === false)
check('… aber weiterhin nicht A’s Trainingsdaten', ((await B.c.from('workouts').select('*').eq('id', wA.id)).data ?? []).length === 0 && ((await B.c.from('workout_sets').select('*').eq('workout_id', wA.id)).data ?? []).length === 0)
check('… und nicht A’s Körpergewicht/Profil', ((await B.c.from('profiles').select('*').eq('id', A.id)).data ?? []).length === 0)
check('Freund B kann liken', (await B.c.rpc('set_like', { p_post: postA.id, p_liked: true })).data === 1)
check('Doppeltes Like zählt einmal', (await B.c.rpc('set_like', { p_post: postA.id, p_liked: true })).data === 1)
const cid = (await B.c.rpc('add_comment', { p_post: postA.id, p_body: 'Stark! 💪' })).data
check('Freund B kann kommentieren', typeof cid === 'string')
check('Leerer Kommentar wird abgelehnt', Boolean((await B.c.rpc('add_comment', { p_post: postA.id, p_body: '   ' })).error))
const social = (await A.c.rpc('get_post_social', { p_post: postA.id })).data
check('A sieht Like und Kommentar von B', social?.likes?.[0]?.name === 'Test B' && social?.comments?.[0]?.body === 'Stark! 💪' && social?.comments?.[0]?.can_delete === true)
const act = (await A.c.rpc('get_activity', {})).data ?? []
check('A’s Aktivität: Like, Kommentar, neuer Freund', ['like', 'comment', 'friend'].every((k) => act.some((a) => a.kind === k && a.actor === 'Test B')))
check('Dritte Person C sieht nichts davon', ((await C.c.rpc('get_feed', {})).data ?? []).length === 0 && (await C.c.rpc('get_post_social', { p_post: postA.id })).data == null)
check('C kann B’s Kommentar nicht löschen', !(await C.c.rpc('delete_comment', { p_comment: cid })).error && (await A.c.rpc('get_post_social', { p_post: postA.id })).data?.comments?.length === 1)
check('A (Beitrag gehört A) darf B’s Kommentar löschen', !(await A.c.rpc('delete_comment', { p_comment: cid })).error && (await A.c.rpc('get_post_social', { p_post: postA.id })).data?.comments?.length === 0)
const friendsB = (await B.c.rpc('get_friends')).data ?? []
check('Freundesliste: du selbst und A mit Wochenzahl', friendsB.length === 2 && friendsB.some((f) => f.is_self) && friendsB.some((f) => f.display_name === 'Test A' && typeof f.week_count === 'number'))
check('B: A als Freund entfernen klappt', !(await B.c.rpc('remove_friend', { p_user: A.id })).error)
check('… danach sieht B A’s Beitrag nicht mehr', ((await B.c.rpc('get_feed', {})).data ?? []).every((p) => p.id !== postA.id))
check('… und kann nicht mehr liken', Boolean((await B.c.rpc('set_like', { p_post: postA.id, p_liked: false })).error))
const newCode = (await A.c.rpc('regenerate_friend_code')).data
check('Neuer Code macht den alten ungültig', newCode !== codeA && Boolean((await C.c.rpc('redeem_friend_code', { p_code: codeA })).error))
check('Mitteilungs-Verteiler nicht per API aufrufbar', Boolean((await A.c.rpc('dispatch_notifications')).error))

// ---------- Integrität ----------
console.log('\nIntegrität')
check('Benutzte Übung kann nicht gelöscht werden', Boolean((await A.c.from('exercises').delete().eq('id', exA.id)).error) || (await A.c.from('exercises').select('id').eq('id', exA.id)).data?.length === 1)
check('Ungültige Werte werden abgelehnt (negative Wdh.)', Boolean((await A.c.from('workout_sets').insert({ ...sA, id: randomUUID(), reps: -1 })).error))
check('A: Training löschen klappt', !(await A.c.from('workouts').delete().eq('id', wA.id)).error)
check('… und löscht seine Sätze mit (CASCADE)', ((await A.c.from('workout_sets').select('id').eq('workout_id', wA.id)).data ?? []).length === 0)
check('A: unbenutzte eigene Übung löschen klappt', !(await A.c.from('exercises').delete().eq('id', exA.id)).error)

console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen\n`)
process.exit(failed ? 1 : 0)
