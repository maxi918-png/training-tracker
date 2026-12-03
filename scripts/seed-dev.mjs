#!/usr/bin/env node
/**
 * Legt in der LOKALEN Supabase einen Demo-Nutzer mit ca. 4 Monaten
 * realistischer Trainingsdaten an – praktisch, um Diagramme und Verlauf
 * beim Entwickeln zu sehen. Läuft nie gegen ein echtes Projekt.
 *
 * Aufruf:  node scripts/seed-dev.mjs            (Krafttraining + Läufe)
 *          node scripts/seed-dev.mjs --laeufe  (nur die Läufe neu anlegen)
 * Login danach (nur lokal):  demo@satzbuch.test / Satzbuch-Demo-2026
 * Für Tests der Registrierung (nur lokal):  neu@satzbuch.test / Satzbuch-Neu-2029 (nach den Passwort-Reset-Tests)
 */
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const DEMO_EMAIL = 'demo@satzbuch.test'
const DEMO_PASSWORD = 'Satzbuch-Demo-2026'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n')
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
const url = env.VITE_SUPABASE_URL
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url ?? '')) {
  console.error('Abbruch: Nur gegen eine lokale Supabase erlaubt.')
  process.exit(1)
}
const sb = createClient(url, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false } })

let { data, error } = await sb.auth.signInWithPassword({ email: DEMO_EMAIL, password: DEMO_PASSWORD })
if (error) {
  ;({ data, error } = await sb.auth.signUp({
    email: DEMO_EMAIL,
    password: DEMO_PASSWORD,
    options: { data: { display_name: 'Max' } },
  }))
  if (error) throw error
}
const uid = data.user.id
const onlyRuns = process.argv.includes('--laeufe')
if (!onlyRuns) await sb.from('workouts').delete().eq('user_id', uid)
await sb.from('runs').delete().eq('user_id', uid)

const { data: exercises } = await sb.from('exercises').select('id,name')
const ex = Object.fromEntries(exercises.map((e) => [e.name, e.id]))

// Startgewichte und Fortschritt pro Woche
const plans = {
  A: [
    ['Bankdrücken', 70, 0.9, [8, 8, 7, 6]],
    ['Schrägbankdrücken', 24, 0.35, [10, 10, 9]],
    ['Schulterdrücken', 40, 0.45, [8, 8, 7]],
    ['Seitheben', 10, 0.12, [12, 12, 12]],
    ['Trizepsdrücken am Kabel', 25, 0.3, [12, 11, 10]],
  ],
  B: [
    ['Kniebeuge', 90, 1.4, [6, 6, 5, 5]],
    ['Rumänisches Kreuzheben', 80, 1, [8, 8, 8]],
    ['Beinpresse', 140, 2, [10, 10, 9]],
    ['Wadenheben', 60, 0.6, [15, 14, 12]],
  ],
  C: [
    ['Kreuzheben', 120, 1.6, [5, 5, 4]],
    ['Klimmzüge', 0, 0, [8, 7, 6]],
    ['Langhantelrudern', 60, 0.7, [10, 9, 8]],
    ['Bizepscurls', 30, 0.3, [10, 10, 8]],
  ],
}

const round = (n) => Math.round(n / 2.5) * 2.5
const today = new Date()
today.setHours(12, 0, 0, 0)
const start = new Date(today)
start.setDate(start.getDate() - 7 * 17)
// auf Montag zurück
start.setDate(start.getDate() - ((start.getDay() + 6) % 7))

const workouts = []
const sets = []
let week = 0
for (let d = new Date(start); d < today && !onlyRuns; d.setDate(d.getDate() + 1)) {
  const dow = (d.getDay() + 6) % 7 // 0 = Montag
  week = Math.floor((d - start) / (7 * 86400000))
  const slot = { 0: 'A', 2: 'B', 4: 'C' }[dow]
  if (!slot) continue
  if (Math.random() < 0.12) continue // mal ausgelassen
  const date = d.toISOString().slice(0, 10)
  const startedAt = new Date(d)
  startedAt.setHours(17 + Math.floor(Math.random() * 3), Math.floor(Math.random() * 60))
  const w = { id: randomUUID(), user_id: uid, date, notes: null, started_at: startedAt.toISOString(), finished_at: null }
  let t = startedAt.getTime()
  for (const [name, base, perWeek, repScheme] of plans[slot]) {
    const weight = base === 0 ? 0 : round(base + perWeek * week + (Math.random() - 0.5) * 2.5)
    repScheme.forEach((reps, i) => {
      t += (90 + Math.random() * 60) * 1000
      const extra = name === 'Klimmzüge' ? Math.floor(week / 4) : Math.random() < 0.15 ? 1 : 0
      sets.push({
        id: randomUUID(),
        workout_id: w.id,
        user_id: uid,
        exercise_id: ex[name],
        set_number: i + 1,
        weight_kg: weight,
        reps: reps + extra,
        rpe: i === repScheme.length - 1 && Math.random() < 0.5 ? 9 : null,
        created_at: new Date(t).toISOString(),
      })
    })
  }
  w.finished_at = new Date(t + 4 * 60000).toISOString()
  workouts.push(w)
}

for (let i = 0; i < workouts.length; i += 200) {
  const { error } = await sb.from('workouts').insert(workouts.slice(i, i + 200))
  if (error) throw error
}
for (let i = 0; i < sets.length; i += 500) {
  const { error } = await sb.from('workout_sets').insert(sets.slice(i, i + 500))
  if (error) throw error
}
// Läufe: Di Hausrunde, Do (manchmal) kurz & zügig, Sa länger – Form 6:05 → 5:35 min/km
const gauss = () => Math.sqrt(-2 * Math.log(Math.max(Math.random(), 1e-12))) * Math.cos(2 * Math.PI * Math.random())
const runs = []
const totalDays = (today - start) / 86400000
for (let d = new Date(start); d < today; d.setDate(d.getDate() + 1)) {
  const dow = (d.getDay() + 6) % 7
  const day = (d - start) / 86400000
  const wk = Math.floor(day / 7)
  let route = null
  if (dow === 1) route = { km: 7.4, hm: 45, kind: 'easy' }
  if (dow === 3 && Math.random() < 0.5) route = { km: 5.0, hm: 0, kind: wk % 2 ? 'tempo' : 'easy' }
  if (dow === 5) route = wk % 4 === 3 ? { km: 14.8, hm: 120, kind: 'easy' } : { km: 10.2, hm: 85, kind: 'easy' }
  if (dow === 3 && wk % 3 === 2) route = { km: 8.0, hm: 20, kind: 'interval' }
  if (dow === 6 && wk === 12) route = { km: 5.0, hm: 10, kind: 'race' }
  if (!route || Math.random() < 0.1) continue
  const level = Math.log(365) + (Math.log(335) - Math.log(365)) * (day / totalDays)
  const km = route.km * (1 + (Math.random() - 0.5) * 0.02)
  const effort = { easy: 0, tempo: -0.06, race: -0.1, interval: -0.02 }[route.kind]
  let lnPace = level + 0.07 * Math.log(km / 10) + 2 * (route.hm / (km * 1000)) + effort + 0.03 * gauss()
  if (Math.random() < 0.04) lnPace += 0.15 // z. B. mit Freunden gequatscht
  const date = d.toISOString().slice(0, 10)
  runs.push({
    id: randomUUID(),
    user_id: uid,
    date,
    distance_m: Math.round(km * 1000),
    duration_s: Math.round(Math.exp(lnPace) * km),
    elevation_gain_m: route.hm || null,
    avg_heart_rate: Math.random() < 0.6 ? Math.round(145 + (route.kind === 'easy' ? 0 : 12) + gauss() * 5) : null,
    rpe: Math.random() < 0.3 ? (route.kind === 'easy' ? 4 : 8) : null,
    kind: route.kind,
    notes: route.kind === 'race' ? 'Parkrun' : null,
    created_at: new Date(d.getTime() + 7 * 3600000).toISOString(),
  })
}
{
  const { error } = await sb.from('runs').insert(runs)
  if (error) throw error
}
console.log(`Demo-Daten angelegt: ${workouts.length} Trainings, ${sets.length} Sätze, ${runs.length} Läufe für ${DEMO_EMAIL}`)
