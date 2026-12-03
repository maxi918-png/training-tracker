/**
 * Laufen: Distanzklassen, faire Vergleichbarkeit und Pace-Trend
 * =============================================================
 *
 * 1. Skala: Distanzklassen
 *    Ausdauerleistung skaliert logarithmisch mit der Strecke. Die Klassen bilden
 *    deshalb ein logarithmisches Raster mit Faktor ≈ √2 von Klasse zu Klasse
 *    (3 · 5 · 7 · 10 · 15 · 21,1 · 30 · 42,2 km). Die Grenzen liegen jeweils
 *    zwischen den Standardstrecken, nicht auf ihnen: Ein 10-km-Lauf, den die Uhr
 *    mal mit 9,97 und mal mit 10,03 km misst, landet immer in derselben Klasse.
 *
 * 2. Bereinigte Pace
 *    Läufe einer Klasse sind trotzdem unterschiedlich lang und unterschiedlich
 *    hügelig. Jeder Lauf wird deshalb auf die Referenzstrecke seiner Klasse und
 *    auf flaches Gelände umgerechnet:
 *
 *      ln(Pace) = Form(t) + β·ln(Strecke / 10 km) + γ·(Höhenmeter / Strecke) + δ·Art + Rauschen
 *
 *    β ist der persönliche Ermüdungsexponent (Riegel: Zeit ∝ Strecke^(1+β),
 *    Startwert 0,06), γ die Kosten eines Höhenmeters in Metern flacher Strecke
 *    (Startwert 2, d. h. 100 Hm auf 10 km ≈ +2 % Pace), δ der Tempo-Unterschied
 *    von Tempoläufen und Wettkämpfen gegenüber lockeren Läufen.
 *
 * 3. Modell: Zustandsraummodell mit Kalman-Glätter
 *    Form(t) ist ein Random Walk – die Form darf sich jederzeit ändern, nach
 *    langen Pausen auch stärker. β, γ und δ sind feste, unbekannte Größen mit
 *    Vorwissen aus der Literatur (Bayes); mit jedem Lauf lernt das Modell sie
 *    für dich persönlich. Ein Kalman-Filter mit Rauch-Tung-Striebel-Glättung
 *    schätzt alles gemeinsam, kommt mit unregelmäßigen Abständen zurecht und
 *    liefert die Unsicherheit gleich mit. Die beiden Rauschgrößen (wie stark
 *    schwankt die Pace von Lauf zu Lauf, wie schnell ändert sich die Form)
 *    werden per Maximum-a-posteriori aus deinen Daten bestimmt. Ausreißer
 *    (Ampelstopps, Gegenwind, Lauf mit Freunden) dämpft eine Huber-Gewichtung.
 *
 *    Pro Distanzklasse läuft derselbe Glätter noch einmal nur auf den Läufen
 *    dieser Klasse – so zeigt jede Klasse ihre eigene Entwicklung, startet aber
 *    mit dem Wissen aus allen Läufen (Partial Pooling).
 */
import type { Run } from './types'

/* ------------------------------------------------------------------ */
/*  Distanzklassen                                                     */
/* ------------------------------------------------------------------ */

export interface DistanceClass {
  id: string
  /** untere Grenze in Metern (einschließlich) */
  min: number
  /** obere Grenze in Metern (ausschließlich) */
  max: number
  /** Referenzstrecke in Metern, auf die die Pace umgerechnet wird */
  ref: number
  /** für Auswahl-Chips, z. B. „10 km“ */
  short: string
  /** Bereich, z. B. „8,5–12 km“ */
  range: string
  /** z. B. „10-km-Klasse“ */
  name: string
}

export const DISTANCE_CLASSES: DistanceClass[] = [
  { id: 'd3', min: 2000, max: 4000, ref: 3000, short: '3 km', range: '2–4 km', name: '3-km-Klasse' },
  { id: 'd5', min: 4000, max: 6000, ref: 5000, short: '5 km', range: '4–6 km', name: '5-km-Klasse' },
  { id: 'd7', min: 6000, max: 8500, ref: 7000, short: '7 km', range: '6–8,5 km', name: '7-km-Klasse' },
  { id: 'd10', min: 8500, max: 12000, ref: 10000, short: '10 km', range: '8,5–12 km', name: '10-km-Klasse' },
  { id: 'd15', min: 12000, max: 17000, ref: 15000, short: '15 km', range: '12–17 km', name: '15-km-Klasse' },
  { id: 'hm', min: 17000, max: 24000, ref: 21097.5, short: 'Halbmarathon', range: '17–24 km', name: 'Halbmarathon-Klasse' },
  { id: 'd30', min: 24000, max: 34000, ref: 30000, short: '30 km', range: '24–34 km', name: '30-km-Klasse' },
  { id: 'm', min: 34000, max: 48000, ref: 42195, short: 'Marathon', range: '34–48 km', name: 'Marathon-Klasse' },
]

const CLASS_BY_ID = new Map(DISTANCE_CLASSES.map((c) => [c.id, c]))
export const classById = (id: string) => CLASS_BY_ID.get(id)

/** Klasse einer Strecke – null unter 2 km und ab 48 km (dort trägt das Modell nicht) */
export function classify(distanceM: number): DistanceClass | null {
  return DISTANCE_CLASSES.find((c) => distanceM >= c.min && distanceM < c.max) ?? null
}

/* ------------------------------------------------------------------ */
/*  Anzeige und Eingabe                                                */
/* ------------------------------------------------------------------ */

const km2 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 })
const km1 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 })
const int = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 })

/** Pace in Sekunden pro km → „5:07“ */
export function fmtPace(secPerKm: number): string {
  if (!Number.isFinite(secPerKm) || secPerKm <= 0) return '–'
  const total = Math.round(secPerKm)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** Laufzeit in Sekunden → „52:13“ bzw. „1:05:12“ */
export function fmtRunTime(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`
}

/** Meter → „10,4 km“ (bis zu zwei Nachkommastellen) */
export const fmtKm = (meters: number) => `${km2.format(meters / 1000)} km`
/** Meter → „86,4 km“ (Summen, eine Nachkommastelle) */
export const fmtKmTotal = (meters: number) => `${km1.format(meters / 1000)} km`
export const fmtHm = (m: number) => `${int.format(m)} Hm`

/** Pace-Unterschied in Sekunden → „12 s“ bzw. „1:05 min“ */
export function fmtPaceDelta(sec: number): string {
  const a = Math.round(Math.abs(sec))
  return a < 60 ? `${a} s` : `${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')} min`
}

/**
 * Zeiteingabe wie bei einer Stoppuhr: Ziffern füllen sich von rechts.
 * „5213“ → 52:13, „10512“ → 1:05:12
 */
export function formatDurationDigits(digits: string): string {
  const d = digits.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 6)
  if (!d) return ''
  const padded = d.padStart(3, '0')
  const sec = padded.slice(-2)
  const rest = padded.slice(0, -2)
  if (rest.length <= 2) return `${Number(rest)}:${sec}`
  return `${Number(rest.slice(0, -2))}:${rest.slice(-2)}:${sec}`
}

/** Ziffern → Sekunden (null bei ungültigen Sekunden/Minuten) */
export function durationFromDigits(digits: string): number | null {
  const d = digits.replace(/\D/g, '').slice(0, 6)
  if (!d) return null
  const padded = d.padStart(6, '0')
  const h = Number(padded.slice(0, 2))
  const m = Number(padded.slice(2, 4))
  const s = Number(padded.slice(4, 6))
  if (s >= 60) return null
  if (h > 0 && m >= 60) return null
  return h * 3600 + m * 60 + s
}

/** Sekunden → Ziffern für die Stoppuhr-Eingabe */
export function digitsFromDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return (h > 0 ? `${h}${pad(m)}${pad(sec)}` : `${m}${pad(sec)}`).replace(/^0+(?=\d)/, '')
}

export const paceOf = (run: Pick<Run, 'distance_m' | 'duration_s'>) => run.duration_s / (run.distance_m / 1000)
export const speedOf = (run: Pick<Run, 'distance_m' | 'duration_s'>) => (run.distance_m / run.duration_s) * 3.6

/* ------------------------------------------------------------------ */
/*  Kleine Lineare Algebra (Matrizen bis 5 × 5)                         */
/* ------------------------------------------------------------------ */

type Vec = number[]
type Mat = number[][]

const dot = (a: Vec, b: Vec) => a.reduce((s, x, i) => s + x * b[i], 0)
const matVec = (A: Mat, v: Vec): Vec => A.map((row) => dot(row, v))
const cloneM = (A: Mat): Mat => A.map((r) => r.slice())
const diag = (v: Vec): Mat => v.map((x, i) => v.map((_, j) => (i === j ? x : 0)))

function matMul(A: Mat, B: Mat): Mat {
  return A.map((row) => B[0].map((_, j) => row.reduce((s, a, k) => s + a * B[k][j], 0)))
}

const transpose = (A: Mat): Mat => A[0].map((_, j) => A.map((r) => r[j]))

function symmetrize(A: Mat) {
  for (let i = 0; i < A.length; i++)
    for (let j = i + 1; j < A.length; j++) {
      const v = (A[i][j] + A[j][i]) / 2
      A[i][j] = v
      A[j][i] = v
    }
}

/** Inverse per Gauß-Jordan mit Spaltenpivotsuche (Kovarianzmatrizen sind positiv definit) */
function inverse(A: Mat): Mat {
  const n = A.length
  const M = A.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    if (Math.abs(M[p][c]) < 1e-18) throw new Error('Matrix nicht invertierbar')
    ;[M[c], M[p]] = [M[p], M[c]]
    const pivot = M[c][c]
    for (let j = 0; j < 2 * n; j++) M[c][j] /= pivot
    for (let r = 0; r < n; r++) {
      if (r === c) continue
      const f = M[r][c]
      if (f === 0) continue
      for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[c][j]
    }
  }
  return M.map((row) => row.slice(n))
}

/* ------------------------------------------------------------------ */
/*  Kalman-Filter + Rauch-Tung-Striebel-Glätter                        */
/* ------------------------------------------------------------------ */

interface Obs {
  /** Zeitpunkt in Tagen */
  t: number
  y: number
  /** Beobachtungsvektor: y = h · Zustand + Rauschen */
  h: Vec
  /** Robustheitsgewicht (1 = normal, kleiner = Ausreißer gedämpft) */
  w: number
}

interface KalmanResult {
  means: Vec[]
  covs: Mat[]
  /** Log-Likelihood (Zerlegung in Vorhersagefehler) */
  ll: number
}

/** Mindestabstand zweier Läufe in Tagen – auch am selben Tag darf sich die Form minimal ändern */
const MIN_DT = 0.1

/**
 * Zustand[0] ist die Form (Random Walk mit Varianz q pro Tag), alle weiteren
 * Zustände sind fest (β, γ, δ …). r ist die Beobachtungsvarianz.
 */
function kalman(obs: Obs[], m0: Vec, P0: Mat, q: number, r: number, smooth = true): KalmanResult {
  const N = obs.length
  const mPred: Vec[] = []
  const PPred: Mat[] = []
  const mF: Vec[] = []
  const PF: Mat[] = []
  let m = m0.slice()
  let P = cloneM(P0)
  let ll = 0

  for (let k = 0; k < N; k++) {
    if (k > 0) {
      P = cloneM(P)
      P[0][0] += q * Math.max(obs[k].t - obs[k - 1].t, MIN_DT)
    }
    mPred.push(m.slice())
    PPred.push(cloneM(P))
    const { y, h, w } = obs[k]
    const Ph = matVec(P, h)
    const S = dot(h, Ph) + r / Math.max(w, 1e-3)
    const nu = y - dot(h, m)
    ll -= 0.5 * (Math.log(2 * Math.PI * S) + (nu * nu) / S)
    const K = Ph.map((v) => v / S)
    m = m.map((v, i) => v + K[i] * nu)
    P = P.map((row, i) => row.map((v, j) => v - K[i] * Ph[j]))
    symmetrize(P)
    mF.push(m.slice())
    PF.push(cloneM(P))
  }

  if (!smooth || N === 0) return { means: mF, covs: PF, ll }

  const ms: Vec[] = new Array(N)
  const Ps: Mat[] = new Array(N)
  ms[N - 1] = mF[N - 1]
  Ps[N - 1] = PF[N - 1]
  for (let k = N - 2; k >= 0; k--) {
    const C = matMul(PF[k], inverse(PPred[k + 1]))
    const dm = ms[k + 1].map((v, i) => v - mPred[k + 1][i])
    ms[k] = mF[k].map((v, i) => v + dot(C[i], dm))
    const dP = Ps[k + 1].map((row, i) => row.map((v, j) => v - PPred[k + 1][i][j]))
    const corr = matMul(matMul(C, dP), transpose(C))
    Ps[k] = PF[k].map((row, i) => row.map((v, j) => v + corr[i][j]))
    symmetrize(Ps[k])
  }
  return { means: ms, covs: Ps, ll }
}

/** Huber-Gewichte aus den geglätteten Residuen */
const HUBER_C = 2

function huberWeights(obs: Obs[], res: KalmanResult, r: number): number[] {
  const sd = Math.sqrt(r)
  return obs.map((o, k) => {
    const e = Math.abs((o.y - dot(o.h, res.means[k])) / sd)
    return e <= HUBER_C ? 1 : HUBER_C / e
  })
}

/* ------------------------------------------------------------------ */
/*  Vorwissen (Startwerte), aus der Laufliteratur                      */
/* ------------------------------------------------------------------ */

export const MODEL_PRIOR = {
  /** Ermüdungsexponent β = Riegel-Exponent − 1 (Riegel 1981: 1,06) */
  beta: { mean: 0.06, sd: 0.03 },
  /** Meter flacher Strecke pro Höhenmeter bei Rundkursen (Energiekosten nach Minetti 2002, GAP-Modelle) */
  gamma: { mean: 2.0, sd: 0.8 },
  /** Tempolauf / Wettkampf schneller als locker (ln-Pace) */
  tempo: { mean: -0.06, sd: 0.04 },
  race: { mean: -0.09, sd: 0.05 },
  /** Startunsicherheit der Form (±15 %) */
  level: { sd: 0.15 },
  /** Abweichung einer Distanzklasse von der Gesamtform (±5 %) */
  classOffset: { sd: 0.05 },
}

/** Formänderung pro √Tag und Lauf-zu-Lauf-Schwankung (ln-Pace) – Startwerte und Suchraster */
const DEFAULT_Q_SD = 0.0025
const DEFAULT_R_SD = 0.04
// geometrisch mit Faktor √2 um die Startwerte
const Q_GRID = [0.00125, 0.0018, 0.0025, 0.0035, 0.005]
const R_GRID = [0.02, 0.028, 0.04, 0.056, 0.08]
/** Ab so vielen Läufen werden die Rauschgrößen aus den Daten geschätzt */
const MIN_RUNS_FOR_TUNING = 10

function logPrior(qSd: number, rSd: number): number {
  const a = (Math.log(qSd) - Math.log(DEFAULT_Q_SD)) / 0.7
  const b = (Math.log(rSd) - Math.log(DEFAULT_R_SD)) / 0.5
  return -0.5 * (a * a + b * b)
}

/* ------------------------------------------------------------------ */
/*  Auswertung                                                         */
/* ------------------------------------------------------------------ */

export interface RunSummary {
  run: Run
  /** gelaufene Pace in s/km */
  pace: number
  /** km/h */
  speed: number
  cls: DistanceClass | null
  /** fließt in den Pace-Trend ein (nicht bei Intervallen und außerhalb der Klassen) */
  modeled: boolean
  /** Pace ohne Höhenmeter (gleiche Strecke) */
  flatPace: number
  /** bereinigt auf die Referenzstrecke der Klasse, flach */
  classPace: number | null
  /** bereinigt auf die Hausstrecke (siehe RunAnalysis.home), flach */
  homePace: number | null
  /** vom Modell als Ausreißer gedämpft */
  outlier: boolean
  /** neuer Bestwert seiner Klasse (es gab davor schon Läufe in der Klasse) */
  record: boolean
  /** Sortierung: Datum, dann Erstellzeit */
  sortKey: string
}

export interface TrendPoint {
  /** Zeitpunkt in ms (Mittag des Laufdatums) */
  x: number
  runId: string
  /** ln-Pace des Trends (lockeres Tempo) */
  mean: number
  /** Standardabweichung (ln-Pace) */
  sd: number
}

export interface RunRecordEvent {
  runId: string
  classId: string
  date: string
  /** bereinigte Pace s/km */
  pace: number
}

export interface RunModelParams {
  beta: number
  betaSd: number
  gamma: number
  gammaSd: number
  tempo: number
  race: number
  /** Formänderung pro √Tag (ln) */
  qSd: number
  /** Lauf-zu-Lauf-Schwankung (ln) */
  rSd: number
  /** Läufe im Modell */
  n: number
  /** Rauschgrößen aus den Daten geschätzt (sonst Startwerte) */
  tuned: boolean
}

export interface RunAnalysis {
  /** alle Läufe, neueste zuerst */
  runs: RunSummary[]
  byId: Map<string, RunSummary>
  /** Klasse mit den meisten Läufen – darauf wird „Alle“ umgerechnet */
  home: DistanceClass
  /** Trend aller Läufe, umgerechnet auf die Hausstrecke (chronologisch) */
  form: TrendPoint[]
  /** Trend je Klasse (chronologisch) */
  classTrends: Record<string, TrendPoint[]>
  params: RunModelParams
  /** Bestwert je Klasse */
  best: Record<string, RunSummary>
  /** neueste zuerst */
  recordEvents: RunRecordEvent[]
}

const DAY_MS = 86_400_000
const noonMs = (isoDate: string) => new Date(`${isoDate}T12:00:00`).getTime()
export const runSortKey = (r: Run) => `${r.date}|${r.created_at}`

interface Row {
  s: RunSummary
  x: number
  t: number
  y: number
  u: number
  w: number
  tempo: number
  race: number
}

const ln10k = Math.log(10_000)
const uOf = (meters: number) => Math.log(meters) - ln10k

function emptyAnalysis(summaries: RunSummary[]): RunAnalysis {
  return {
    runs: summaries,
    byId: new Map(summaries.map((s) => [s.run.id, s])),
    home: classById('d10')!,
    form: [],
    classTrends: {},
    params: {
      beta: MODEL_PRIOR.beta.mean,
      betaSd: MODEL_PRIOR.beta.sd,
      gamma: MODEL_PRIOR.gamma.mean,
      gammaSd: MODEL_PRIOR.gamma.sd,
      tempo: MODEL_PRIOR.tempo.mean,
      race: MODEL_PRIOR.race.mean,
      qSd: DEFAULT_Q_SD,
      rSd: DEFAULT_R_SD,
      n: 0,
      tuned: false,
    },
    best: {},
    recordEvents: [],
  }
}

/** Robuste Glättung: Huber-Gewichte bestimmen, dann endgültig glätten */
function robustSmooth(obs: Obs[], m0: Vec, P0: Mat, q: number, r: number, iterations = 2) {
  let weighted = obs
  let res = kalman(weighted, m0, P0, q, r)
  for (let i = 0; i < iterations; i++) {
    const w = huberWeights(obs, res, r)
    weighted = obs.map((o, k) => ({ ...o, w: w[k] }))
    res = kalman(weighted, m0, P0, q, r)
  }
  return { res, obs: weighted }
}

/** Gesamtmodell über alle Läufe: Form(t), β, γ, δ_Tempo, δ_Wettkampf */
function fitGlobal(rows: Row[]) {
  const P = MODEL_PRIOR
  const first = rows[0]
  const level0 =
    first.y - P.beta.mean * first.u - P.gamma.mean * first.w - P.tempo.mean * first.tempo - P.race.mean * first.race
  const m0 = [level0, P.beta.mean, P.gamma.mean, P.tempo.mean, P.race.mean]
  const P0 = diag([P.level.sd ** 2, P.beta.sd ** 2, P.gamma.sd ** 2, P.tempo.sd ** 2, P.race.sd ** 2])
  const obs: Obs[] = rows.map((r) => ({ t: r.t, y: r.y, h: [1, r.u, r.w, r.tempo, r.race], w: 1 }))

  // 1) Ausreißer mit Startwerten erkennen
  let q = DEFAULT_Q_SD ** 2
  let r = DEFAULT_R_SD ** 2
  let tuned = false
  const pre = robustSmooth(obs, m0, P0, q, r)

  // 2) Rauschgrößen per Maximum-a-posteriori auf einem Raster wählen
  if (rows.length >= MIN_RUNS_FOR_TUNING) {
    let best = -Infinity
    for (const qs of Q_GRID)
      for (const rs of R_GRID) {
        const score = kalman(pre.obs, m0, P0, qs * qs, rs * rs, false).ll + logPrior(qs, rs)
        if (score > best) {
          best = score
          q = qs * qs
          r = rs * rs
        }
      }
    tuned = true
  }

  // 3) Endgültig robust glätten
  const fin = robustSmooth(obs, m0, P0, q, r)
  return { ...fin, q, r, tuned }
}

/** Trend einer Distanzklasse (lokales Niveau), Start aus der Gesamtform */
function fitClass(rows: { t: number; z: number }[], prior: { mean: number; var: number }, q: number, r: number) {
  const obs: Obs[] = rows.map((row) => ({ t: row.t, y: row.z, h: [1], w: 1 }))
  return robustSmooth(obs, [prior.mean], [[prior.var]], q, r).res
}

/** Lineare Interpolation einer Größe über die Lauf-Zeitpunkte */
function interpolate(ts: number[], vs: number[], t: number): number {
  if (t <= ts[0]) return vs[0]
  if (t >= ts[ts.length - 1]) return vs[vs.length - 1]
  let i = 1
  while (ts[i] < t) i++
  const a = (t - ts[i - 1]) / (ts[i] - ts[i - 1] || 1)
  return vs[i - 1] + a * (vs[i] - vs[i - 1])
}

export function analyzeRuns(input: Run[]): RunAnalysis {
  const sorted = [...input].sort((a, b) => runSortKey(a).localeCompare(runSortKey(b)))
  const summaries: RunSummary[] = sorted.map((run) => {
    const pace = paceOf(run)
    const cls = classify(run.distance_m)
    return {
      run,
      pace,
      speed: speedOf(run),
      cls,
      modeled: Boolean(cls) && run.kind !== 'interval',
      flatPace: pace,
      classPace: null,
      homePace: null,
      outlier: false,
      record: false,
      sortKey: runSortKey(run),
    }
  })

  const rows: Row[] = []
  let sameDay = 0
  for (const s of summaries) {
    if (!s.modeled) continue
    const x = noonMs(s.run.date)
    const prev = rows[rows.length - 1]
    sameDay = prev && prev.x === x ? sameDay + 1 : 0
    rows.push({
      s,
      x,
      t: x / DAY_MS + sameDay * 0.01,
      y: Math.log(s.pace),
      u: uOf(s.run.distance_m),
      w: (s.run.elevation_gain_m ?? 0) / s.run.distance_m,
      tempo: s.run.kind === 'tempo' ? 1 : 0,
      race: s.run.kind === 'race' ? 1 : 0,
    })
  }

  const newestFirst = [...summaries].reverse()
  if (rows.length === 0) return emptyAnalysis(newestFirst)

  // --- Gesamtmodell ---
  const global = fitGlobal(rows)
  const last = global.res.means[rows.length - 1]
  const lastCov = global.res.covs[rows.length - 1]
  const [, beta, gamma, tempo, race] = last
  const params: RunModelParams = {
    beta,
    betaSd: Math.sqrt(lastCov[1][1]),
    gamma,
    gammaSd: Math.sqrt(lastCov[2][2]),
    tempo,
    race,
    qSd: Math.sqrt(global.q),
    rSd: Math.sqrt(global.r),
    n: rows.length,
    tuned: global.tuned,
  }
  const effort = (row: Row) => tempo * row.tempo + race * row.race

  // Hausstrecke: Klasse mit den meisten Läufen (bei Gleichstand näher an 10 km)
  const counts = new Map<string, number>()
  for (const row of rows) counts.set(row.s.cls!.id, (counts.get(row.s.cls!.id) ?? 0) + 1)
  const home = [...counts.entries()]
    .map(([id, n]) => ({ c: classById(id)!, n }))
    .sort((a, b) => b.n - a.n || Math.abs(uOf(a.c.ref)) - Math.abs(uOf(b.c.ref)))[0].c
  const uHome = uOf(home.ref)

  // Bereinigte Werte je Lauf (mit der tatsächlichen Anstrengung)
  rows.forEach((row, k) => {
    const flat = row.y - gamma * row.w
    row.s.flatPace = Math.exp(flat)
    row.s.classPace = Math.exp(flat - beta * (row.u - uOf(row.s.cls!.ref)))
    row.s.homePace = Math.exp(flat - beta * (row.u - uHome))
    row.s.outlier = global.obs[k].w < 0.6
  })
  // Läufe außerhalb des Modells: nur Höhenmeter herausrechnen
  for (const s of summaries) {
    if (s.modeled) continue
    s.flatPace = Math.exp(Math.log(s.pace) - gamma * ((s.run.elevation_gain_m ?? 0) / s.run.distance_m))
  }

  // Gesamtform, umgerechnet auf die Hausstrecke
  const levels = global.res.means.map((m) => m[0])
  const levelVar = global.res.covs.map((c) => c[0][0])
  const form: TrendPoint[] = rows.map((row, k) => ({
    x: row.x,
    runId: row.s.run.id,
    mean: levels[k] + beta * uHome,
    sd: Math.sqrt(levelVar[k]),
  }))

  // --- Trend je Klasse ---
  const ts = rows.map((r) => r.t)
  const classTrends: Record<string, TrendPoint[]> = {}
  const byClass = new Map<string, Row[]>()
  for (const row of rows) {
    const list = byClass.get(row.s.cls!.id)
    if (list) list.push(row)
    else byClass.set(row.s.cls!.id, [row])
  }
  for (const [id, list] of byClass) {
    const uRef = uOf(classById(id)!.ref)
    const t0 = list[0].t
    const prior = {
      mean: interpolate(ts, levels, t0) + beta * uRef,
      var: interpolate(ts, levelVar, t0) + MODEL_PRIOR.classOffset.sd ** 2,
    }
    // lockeres Tempo als Maßstab: Tempo-/Wettkampf-Effekt für den Trend herausrechnen
    const z = list.map((row) => ({ t: row.t, z: Math.log(row.s.classPace!) - effort(row) }))
    const res = fitClass(z, prior, global.q, global.r)
    classTrends[id] = list.map((row, k) => ({
      x: row.x,
      runId: row.s.run.id,
      mean: res.means[k][0],
      sd: Math.sqrt(res.covs[k][0][0]),
    }))
  }

  // --- Bestwerte (bereinigte Pace je Klasse, chronologisch) ---
  const best: Record<string, RunSummary> = {}
  const recordEvents: RunRecordEvent[] = []
  for (const row of rows) {
    const id = row.s.cls!.id
    const prev = best[id]
    if (!prev || row.s.classPace! < prev.classPace! - 0.5) {
      if (prev) {
        row.s.record = true
        recordEvents.push({ runId: row.s.run.id, classId: id, date: row.s.run.date, pace: row.s.classPace! })
      }
      best[id] = row.s
    }
  }

  return {
    runs: newestFirst,
    byId: new Map(summaries.map((s) => [s.run.id, s])),
    home,
    form,
    classTrends,
    params,
    best,
    recordEvents: recordEvents.reverse(),
  }
}

/* ------------------------------------------------------------------ */
/*  Entwicklung im gewählten Zeitraum                                  */
/* ------------------------------------------------------------------ */

export interface TrendChange {
  /** Trend-Pace am Anfang und Ende (s/km) */
  from: number
  to: number
  /** Unterschied in s/km (negativ = schneller geworden) */
  deltaSec: number
  /** Unterschied in Prozent (negativ = schneller) */
  pct: number
  /** statistisch klar (sonst nur Tendenz) */
  clear: boolean
  /** Zeitpunkt des ersten Laufs im Zeitraum (ms) */
  since: number
  runs: number
}

/** Mindestens drei Läufe über mindestens zwei Wochen, sonst kein Trend */
export function trendChange(points: TrendPoint[], since: Date | null): TrendChange | null {
  const pts = since ? points.filter((p) => p.x >= since.getTime()) : points
  if (pts.length < 3) return null
  const a = pts[0]
  const b = pts[pts.length - 1]
  if (b.x - a.x < 14 * DAY_MS) return null
  const d = b.mean - a.mean
  // konservativ: Korrelation der beiden Schätzungen vernachlässigt
  const sd = Math.sqrt(a.sd ** 2 + b.sd ** 2)
  return {
    from: Math.exp(a.mean),
    to: Math.exp(b.mean),
    deltaSec: Math.exp(b.mean) - Math.exp(a.mean),
    pct: (Math.exp(d) - 1) * 100,
    clear: Math.abs(d) > 1.28 * sd,
    since: a.x,
    runs: pts.length,
  }
}

/** 90-%-Band einer Trend-Pace (s/km): schneller … langsamer */
export const trendBand = (p: TrendPoint): [number, number] => [Math.exp(p.mean - 1.645 * p.sd), Math.exp(p.mean + 1.645 * p.sd)]
