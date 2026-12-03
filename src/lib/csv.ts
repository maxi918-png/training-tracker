import { compareSets, e1rm, extraLoad, setVolume, workoutSortKey } from './analytics'
import { todayISO } from './format'
import type { Snapshot } from './types'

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

export type ExportResult = 'shared' | 'downloaded' | 'cancelled'

/** Auf dem iPhone über das Teilen-Menü (→ „In Dateien sichern“), am Computer als Download */
export async function exportCsv(snap: Snapshot): Promise<ExportResult> {
  const filename = `satzbuch-export-${todayISO()}.csv`
  const file = new File(['﻿', buildCsv(snap)], filename, { type: 'text/csv;charset=utf-8' })
  const touch = window.matchMedia('(pointer: coarse)').matches
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Satzbuch-Export' })
      return 'shared'
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return 'cancelled'
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'downloaded'
}
