import { compareSets, e1rm, extraLoad, setVolume, workoutSortKey } from './analytics'
import { analyzeRuns } from './running'
import { todayISO } from './format'
import { RUN_KINDS, type Snapshot } from './types'

const dec = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2, useGrouping: false })

function cell(v: string | number | null | undefined): string {
  if (v == null) return ''
  const s = typeof v === 'number' ? dec.format(v) : v
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const time = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : ''

/**
 * Alle Sätze als CSV – Semikolon und Dezimalkomma, damit Excel und Numbers
 * die Datei auf deutschen Systemen direkt richtig öffnen.
 */
export function buildCsv(snap: Snapshot): string {
  const header = [
    'Datum',
    'Übung',
    'Muskelgruppe',
    'Satz',
    'Gewicht (kg)',
    'Wiederholungen',
    'RPE',
    'Geschätztes 1RM (kg)',
    'Volumen (kg)',
    'Trainingsbeginn',
    'Trainingsende',
    'Notiz',
    'Trainings-ID',
  ]
  const workouts = Object.values(snap.workouts).sort((a, b) => workoutSortKey(a).localeCompare(workoutSortKey(b)))
  const setsByWorkout = new Map<string, typeof snap.sets[string][]>()
  for (const s of Object.values(snap.sets)) {
    const list = setsByWorkout.get(s.workout_id)
    if (list) list.push(s)
    else setsByWorkout.set(s.workout_id, [s])
  }

  const bodyWeight = snap.profile?.body_weight_kg ?? 0
  const lines = [header.map(cell).join(';')]
  for (const w of workouts) {
    const sets = (setsByWorkout.get(w.id) ?? []).sort(
      (a, b) =>
        (snap.exercises[a.exercise_id]?.name ?? '').localeCompare(snap.exercises[b.exercise_id]?.name ?? '', 'de') ||
        compareSets(a, b),
    )
    for (const s of sets) {
      const ex = snap.exercises[s.exercise_id]
      lines.push(
        [
          cell(w.date.split('-').reverse().join('.')),
          cell(ex?.name ?? 'Unbekannt'),
          cell(ex?.muscle_group ?? ''),
          cell(s.set_number),
          cell(s.weight_kg),
          cell(s.reps),
          cell(s.rpe),
          cell(Math.round(e1rm(s.weight_kg, s.reps) * 10) / 10),
          cell(setVolume(s, extraLoad(ex, bodyWeight))),
          cell(time(w.started_at)),
          cell(time(w.finished_at)),
          cell(w.notes ?? ''),
          cell(w.id),
        ].join(';'),
      )
    }
  }
  return lines.join('\r\n')
}

/** Dauer immer als h:mm:ss – so erkennen Excel und Numbers sie zuverlässig als Zeit */
function hms(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
}

/** Alle Läufe als CSV (eigene Datei, weil die Spalten andere sind als bei Sätzen) */
export function buildRunsCsv(snap: Snapshot): string {
  const analysis = analyzeRuns(Object.values(snap.runs ?? {}))
  const header = [
    'Datum',
    'Art',
    'Strecke (km)',
    'Zeit',
    'Zeit (s)',
    'Pace (min/km)',
    'Pace (s/km)',
    'km/h',
    'Höhenmeter',
    'Puls Ø',
    'Anstrengung',
    'Distanzklasse',
    'Bereinigte Pace (min/km)',
    'Notiz',
    'Lauf-ID',
  ]
  const lines = [header.map(cell).join(';')]
  for (const s of [...analysis.runs].reverse()) {
    const r = s.run
    lines.push(
      [
        cell(r.date.split('-').reverse().join('.')),
        cell(RUN_KINDS.find((k) => k.value === r.kind)?.label ?? r.kind),
        cell(Math.round(r.distance_m) / 1000),
        cell(hms(r.duration_s)),
        cell(r.duration_s),
        cell(hms(s.pace)),
        cell(Math.round(s.pace)),
        cell(Math.round(s.speed * 100) / 100),
        cell(r.elevation_gain_m),
        cell(r.avg_heart_rate),
        cell(r.rpe),
        cell(s.cls?.short ?? ''),
        cell(s.classPace != null ? hms(s.classPace) : ''),
        cell(r.notes ?? ''),
        cell(r.id),
      ].join(';'),
    )
  }
  return lines.join('\r\n')
}

export type ExportResult = 'shared' | 'downloaded' | 'cancelled'

/**
 * Auf dem iPhone über das Teilen-Menü (→ „In Dateien sichern“), am Computer als Download.
 * Sätze und Läufe kommen als zwei Dateien.
 */
export async function exportCsv(snap: Snapshot): Promise<ExportResult> {
  const day = todayISO()
  const files: File[] = []
  if (Object.keys(snap.sets).length)
    files.push(new File(['\ufeff', buildCsv(snap)], `satzbuch-saetze-${day}.csv`, { type: 'text/csv;charset=utf-8' }))
  if (Object.keys(snap.runs ?? {}).length)
    files.push(new File(['\ufeff', buildRunsCsv(snap)], `satzbuch-laeufe-${day}.csv`, { type: 'text/csv;charset=utf-8' }))
  const touch = window.matchMedia('(pointer: coarse)').matches
  if (touch && navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files, title: 'Satzbuch-Export' })
      return 'shared'
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return 'cancelled'
    }
  }
  for (const file of files) {
    const url = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = url
    a.download = file.name
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  return 'downloaded'
}
