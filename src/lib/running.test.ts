import { describe, expect, it } from 'vitest'
import {
  analyzeRuns,
  classify,
  digitsFromDuration,
  durationFromDigits,
  fmtKm,
  fmtPace,
  fmtPaceDelta,
  fmtRunTime,
  formatDurationDigits,
  trendChange,
} from './running'
import type { Run, RunKind } from './types'
import { applyOp, replay } from '../data/store'
import { emptySnapshot, type Snapshot } from './types'

/* ---------- Hilfen für künstliche Daten ---------- */

/** Reproduzierbarer Zufall (mulberry32) */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function gauss(rand: () => number) {
  const u = Math.max(rand(), 1e-12)
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand())
}

let n = 0
function run(date: string, km: number, seconds: number, extra: Partial<Run> = {}): Run {
  n++
  return {
    id: `r${n}`,
    user_id: 'u',
    date,
    distance_m: Math.round(km * 1000),
    duration_s: Math.round(seconds),
    elevation_gain_m: null,
    avg_heart_rate: null,
    rpe: null,
    kind: 'easy',
    notes: null,
    created_at: `${date}T18:00:${String(n % 60).padStart(2, '0')}Z`,
    ...extra,
  }
}

const iso = (day: number) => {
  const d = new Date(Date.UTC(2025, 0, 1) + day * 86_400_000)
  return d.toISOString().slice(0, 10)
}

/* ---------- Skala ---------- */

describe('Distanzklassen', () => {
  it('Standardstrecken liegen mitten in ihrer Klasse – GPS-Schwankungen ändern die Klasse nicht', () => {
    for (const [lo, hi, id] of [
      [4900, 5100, 'd5'],
      [9950, 10050, 'd10'],
      [20900, 21300, 'hm'],
      [41900, 42500, 'm'],
    ] as const) {
      expect(classify(lo)?.id).toBe(id)
      expect(classify(hi)?.id).toBe(id)
    }
  })
  it('Grenzen sind halboffen und lückenlos', () => {
    expect(classify(8499)?.id).toBe('d7')
    expect(classify(8500)?.id).toBe('d10')
    expect(classify(11999)?.id).toBe('d10')
    expect(classify(12000)?.id).toBe('d15')
  })
  it('sehr kurze und sehr lange Läufe bekommen keine Klasse', () => {
    expect(classify(1500)).toBeNull()
    expect(classify(55000)).toBeNull()
  })
})

/* ---------- Anzeige und Eingabe ---------- */

describe('Formatierung und Zeiteingabe', () => {
  it('formatiert Pace, Zeit, Strecke', () => {
    expect(fmtPace(307)).toBe('5:07')
    expect(fmtPace(299.6)).toBe('5:00')
    expect(fmtRunTime(3133)).toBe('52:13')
    expect(fmtRunTime(3912)).toBe('1:05:12')
    expect(fmtKm(10400)).toBe('10,4 km')
    expect(fmtKm(10020)).toBe('10,02 km')
    expect(fmtPaceDelta(-12.4)).toBe('12 s')
    expect(fmtPaceDelta(65)).toBe('1:05 min')
  })
  it('Stoppuhr-Eingabe füllt sich von rechts', () => {
    expect(formatDurationDigits('')).toBe('')
    expect(formatDurationDigits('5')).toBe('0:05')
    expect(formatDurationDigits('521')).toBe('5:21')
    expect(formatDurationDigits('5213')).toBe('52:13')
    expect(formatDurationDigits('10512')).toBe('1:05:12')
    expect(formatDurationDigits('0052')).toBe('0:52')
    expect(formatDurationDigits('52:13')).toBe('52:13')
  })
  it('rechnet Ziffern in Sekunden um und prüft sie', () => {
    expect(durationFromDigits('5213')).toBe(3133)
    expect(durationFromDigits('10512')).toBe(3912)
    expect(durationFromDigits('7500')).toBe(4500) // 75 min ist erlaubt
    expect(durationFromDigits('560')).toBeNull() // 60 Sekunden gibt es nicht
    expect(durationFromDigits('16500')).toBeNull() // 1 h 65 min
    expect(durationFromDigits('')).toBeNull()
    for (const s of [45, 3133, 3912, 7265]) expect(durationFromDigits(digitsFromDuration(s))).toBe(s)
  })
})

/* ---------- Modell ---------- */

describe('Lauf-Modell (Kalman-Glätter)', () => {
  // Ein Jahr, 150 Läufe: Form 6:00 → 5:30 auf 10 km, Ermüdungsexponent 0,08,
  // 1 Höhenmeter = 2,5 m Strecke, Tempoläufe 6 % und Wettkämpfe 10 % schneller,
  // 3 % Rauschen und vier Ausreißer (Gehpausen).
  const rand = rng(42)
  const TRUE_BETA = 0.08
  const TRUE_GAMMA = 2.5
  const days = 360
  const runs: Run[] = []
  const outlierIds: string[] = []
  for (let i = 0; i < 150; i++) {
    const day = Math.floor((i / 150) * days + rand() * 2)
    const level = Math.log(360) + (Math.log(330) - Math.log(360)) * (day / days)
    const km = [5, 7, 10, 10, 15][Math.floor(rand() * 5)] * (0.95 + rand() * 0.1)
    const hm = rand() < 0.5 ? 0 : Math.round(rand() * 150)
    const kindRoll = rand()
    const kind: RunKind = kindRoll < 0.15 ? 'tempo' : kindRoll < 0.2 ? 'race' : 'easy'
    const effort = kind === 'tempo' ? -0.06 : kind === 'race' ? -0.1 : 0
    let lnPace = level + TRUE_BETA * Math.log(km / 10) + TRUE_GAMMA * (hm / (km * 1000)) + effort + 0.03 * gauss(rand)
    const outlier = i === 30 || i === 70 || i === 100 || i === 130
    if (outlier) lnPace += 0.25
    const r = run(iso(day), km, Math.exp(lnPace) * km, { elevation_gain_m: hm || null, kind })
    if (outlier) outlierIds.push(r.id)
    runs.push(r)
  }
  const a = analyzeRuns(runs)

  it('lernt den persönlichen Ermüdungsexponenten und die Kosten der Höhenmeter', () => {
    expect(a.params.n).toBe(150)
    expect(a.params.tuned).toBe(true)
    expect(a.params.beta).toBeGreaterThan(0.05)
    expect(a.params.beta).toBeLessThan(0.11)
    expect(a.params.gamma).toBeGreaterThan(1.2)
    expect(a.params.gamma).toBeLessThan(3.8)
    expect(a.params.tempo).toBeLessThan(-0.03)
    expect(a.params.race).toBeLessThan(-0.05)
  })

  it('findet die wahre Form am Ende (auf 10 km, flach, locker) auf ±2,5 % genau', () => {
    const last = a.form[a.form.length - 1]
    const home = a.home.ref
    const at10k = last.mean - a.params.beta * Math.log(home / 10_000)
    expect(Math.abs(Math.exp(at10k) / 330 - 1)).toBeLessThan(0.025)
  })

  it('misst die Verbesserung über das Jahr (wahr: −8,3 %) und erkennt sie als klar', () => {
    const change = trendChange(a.form, null)!
    expect(change.pct).toBeLessThan(-5.5)
    expect(change.pct).toBeGreaterThan(-11)
    expect(change.clear).toBe(true)
    const c10 = trendChange(a.classTrends.d10, null)!
    expect(c10.deltaSec).toBeLessThan(-12)
    expect(c10.clear).toBe(true)
  })

  it('dämpft Ausreißer, statt dem Trend zu folgen', () => {
    const flagged = outlierIds.filter((id) => a.byId.get(id)!.outlier)
    expect(flagged.length).toBeGreaterThanOrEqual(3)
  })

  it('bereinigt Läufe einer Klasse auf die Referenzstrecke', () => {
    const d10 = a.runs.filter((s) => s.cls?.id === 'd10' && s.run.kind === 'easy' && !s.outlier)
    // nach der Bereinigung streuen die 10-km-Läufe weniger als vorher
    const spread = (xs: number[]) => {
      const m = xs.reduce((s, x) => s + x, 0) / xs.length
      return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length)
    }
    const late = d10.filter((s) => s.run.date >= iso(270))
    expect(spread(late.map((s) => Math.log(s.classPace!)))).toBeLessThan(spread(late.map((s) => Math.log(s.pace))))
  })
})

describe('Lauf-Modell mit wenigen Daten', () => {
  it('kommt mit zwei Läufen aus und behauptet noch keinen Trend', () => {
    const a = analyzeRuns([run('2025-03-01', 5, 1650), run('2025-03-04', 5.1, 1660)])
    expect(a.form).toHaveLength(2)
    expect(a.params.tuned).toBe(false)
    expect(trendChange(a.form, null)).toBeNull()
    expect(a.home.id).toBe('d5')
  })

  it('rechnet Höhenmeter heraus und lässt Intervalle aus dem Trend', () => {
    const hilly = run('2025-03-01', 10, 3300, { elevation_gain_m: 200 })
    const interval = run('2025-03-02', 8, 2600, { kind: 'interval' })
    const short = run('2025-03-03', 1.2, 400)
    const a = analyzeRuns([hilly, interval, short, run('2025-03-02', 10, 3250)])
    const h = a.byId.get(hilly.id)!
    expect(h.flatPace).toBeLessThan(h.pace)
    expect(a.byId.get(interval.id)!.modeled).toBe(false)
    expect(a.byId.get(interval.id)!.classPace).toBeNull()
    expect(a.byId.get(short.id)!.cls).toBeNull()
    expect(a.form).toHaveLength(2)
  })

  it('zählt einen Lauf nur dann als Bestwert, wenn es in der Klasse schon einen gab', () => {
    const a = analyzeRuns([run('2025-03-01', 10, 3300), run('2025-03-05', 10, 3200), run('2025-03-09', 10, 3400)])
    expect(a.recordEvents).toHaveLength(1)
    expect(a.best.d10.run.duration_s).toBe(3200)
    expect(a.runs.find((s) => s.run.duration_s === 3300)!.record).toBe(false)
  })

  it('verkraftet zwei Läufe am selben Tag', () => {
    const a = analyzeRuns([run('2025-03-01', 5, 1600), run('2025-03-01', 5, 1650), run('2025-03-02', 5, 1620)])
    expect(a.form.every((p) => Number.isFinite(p.mean) && p.sd > 0)).toBe(true)
  })
})

describe('Läufe in der Offline-Warteschlange', () => {
  it('legt an, ändert und löscht Läufe lokal', () => {
    const r = run('2025-03-01', 5, 1600)
    let s: Snapshot = emptySnapshot()
    s = applyOp(s, { opId: 'a', kind: 'upsert', table: 'runs', row: r })
    s = applyOp(s, { opId: 'b', kind: 'upsert', table: 'runs', row: { ...r, duration_s: 1580 } })
    expect(s.runs[r.id].duration_s).toBe(1580)
    s = applyOp(s, { opId: 'c', kind: 'delete', table: 'runs', rowId: r.id })
    expect(s.runs[r.id]).toBeUndefined()
  })
  it('alte Zwischenspeicher ohne Läufe funktionieren weiter', () => {
    const old = { profile: null, exercises: {}, workouts: {}, sets: {} } as unknown as Snapshot
    const next = replay(old, [{ opId: 'a', kind: 'upsert', table: 'runs', row: run('2025-03-01', 5, 1600) }])
    expect(Object.keys(next.runs)).toHaveLength(1)
  })
})

describe('CSV-Export der Läufe', () => {
  it('schreibt Zeiten als h:mm:ss, Dezimalkomma und Distanzklasse', async () => {
    const { buildRunsCsv } = await import('./csv')
    const snap: Snapshot = { ...emptySnapshot(), runs: { a: { ...run('2025-03-01', 10.2, 3133), id: 'a', elevation_gain_m: 85 } } }
    const [header, line] = buildRunsCsv(snap).split('\r\n')
    expect(header.split(';')[0]).toBe('Datum')
    const cols = line.split(';')
    expect(cols[0]).toBe('01.03.2025')
    expect(cols[2]).toBe('10,2')
    expect(cols[3]).toBe('0:52:13')
    expect(cols[5]).toBe('0:05:07')
    expect(cols[8]).toBe('85')
    expect(cols[11]).toBe('10 km')
  })
})
