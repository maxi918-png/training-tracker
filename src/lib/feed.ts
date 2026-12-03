/**
 * Feed: Zusammenfassungen für Beiträge, Freundes-Codes, Avatare.
 *
 * Ein Beitrag enthält nur eine Zusammenfassung (Titel, Kennzahlen, Highlights) –
 * Freunde bekommen nie Zugriff auf deine Trainings-, Satz- oder Lauf-Tabellen.
 */
import { e1rm, PR_LABEL, type DataIndex, type WorkoutSummary } from './analytics'
import { fmtE1RM, fmtNum } from './format'
import type { RunSummary } from './running'
import { RUN_KINDS, type PostSummary } from './types'

/* ------------------------------------------------------------------ */
/*  Zusammenfassungen                                                  */
/* ------------------------------------------------------------------ */

export function workoutPostSummary(w: WorkoutSummary, index: DataIndex): PostSummary {
  const exercises = w.blocks.map((b) => {
    const ex = index.histories.get(b.exerciseId)?.exercise
    const bw = Boolean(ex?.is_bodyweight)
    // bester Satz: höchstes Gewicht, bei Gleichstand mehr Wiederholungen
    const top = b.sets.reduce((a, s) => (s.weight_kg > a.weight_kg || (s.weight_kg === a.weight_kg && s.reps > a.reps) ? s : a))
    const best = bw && top.weight_kg === 0 ? `${top.reps} Wdh.` : `${fmtNum(top.weight_kg)} kg × ${top.reps}`
    return { name: ex?.name ?? 'Übung', sets: b.sets.length, best }
  })
  const prs = index.prEvents
    .filter((p) => p.workoutId === w.workout.id)
    .map((p) => ({
      name: index.histories.get(p.exerciseId)?.exercise.name ?? 'Übung',
      label: PR_LABEL[p.kind],
      value: p.kind === 'reps' ? `${p.reps} Wdh.` : p.kind === 'e1rm' ? fmtE1RM(e1rm(p.weight, p.reps)) : `${fmtNum(p.weight)} kg`,
    }))
  return {
    v: 1,
    type: 'workout',
    title: w.title,
    durationMin: w.durationMin,
    sets: w.setCount,
    volume: Math.round(w.volume),
    exercises: exercises.slice(0, 12),
    prs: prs.slice(0, 6),
  }
}

export function runPostSummary(s: RunSummary): PostSummary {
  const r = s.run
  return {
    v: 1,
    type: 'run',
    title: RUN_KINDS.find((k) => k.value === r.kind)?.title ?? 'Lauf',
    distance_m: r.distance_m,
    duration_s: r.duration_s,
    pace: Math.round(s.pace),
    elevation_gain_m: r.elevation_gain_m,
    avg_heart_rate: r.avg_heart_rate,
    kind: r.kind,
    className: s.cls?.name ?? null,
    classPace: s.classPace != null ? Math.round(s.classPace) : null,
    record: s.record,
  }
}

/** Gleiche Zusammenfassung? (für das Nachziehen nach Änderungen am Training) */
export const sameSummary = (a: PostSummary, b: PostSummary) => JSON.stringify(a) === JSON.stringify(b)

/* ------------------------------------------------------------------ */
/*  Freundes-Code                                                      */
/* ------------------------------------------------------------------ */

/** Eingabe säubern: Großbuchstaben, ohne Leerzeichen und Bindestriche, höchstens 8 Zeichen */
export const normalizeCode = (input: string) => input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)

/** Codes bestehen nur aus Zeichen ohne Verwechslungsgefahr (kein 0/O, 1/I) */
export const isValidCode = (code: string) => /^[A-HJ-NP-Z2-9]{8}$/.test(code)

/** „K7QX2M9P“ → „K7QX-2M9P“ */
export const formatCode = (code: string) => (code.length > 4 ? `${code.slice(0, 4)}-${code.slice(4)}` : code)

/** Einladungslink (öffnet die App im Browser; dort lässt sich der Code annehmen) */
export function inviteLink(code: string): string {
  const base = `${window.location.origin}${window.location.pathname}`
  return `${base}#/freund/${code}`
}

/* ------------------------------------------------------------------ */
/*  Avatare                                                            */
/* ------------------------------------------------------------------ */

export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || '?'
  )
}

/** Gleiche Person = gleiche Farbe; gedämpfte, gut lesbare Töne */
const AVATAR_HUES = [95, 150, 190, 215, 260, 300, 340, 25, 45]
export function avatarHue(userId: string): number {
  let h = 0
  for (let i = 0; i < userId.length; i++) h = (h * 31 + userId.charCodeAt(i)) >>> 0
  return AVATAR_HUES[h % AVATAR_HUES.length]
}

/* ------------------------------------------------------------------ */
/*  Zeit                                                               */
/* ------------------------------------------------------------------ */

const dayFmt = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' })

/** „gerade eben“, „vor 5 Min.“, „vor 3 Std.“, „gestern“, „vor 4 Tagen“, „12. Nov.“ */
export function timeAgo(iso: string, now = Date.now()): string {
  const t = new Date(iso).getTime()
  const s = Math.max(0, (now - t) / 1000)
  if (s < 60) return 'gerade eben'
  if (s < 3600) return `vor ${Math.floor(s / 60)} Min.`
  if (s < 86_400) return `vor ${Math.floor(s / 3600)} Std.`
  const days = Math.floor(s / 86_400)
  if (days === 1) return 'gestern'
  if (days < 7) return `vor ${days} Tagen`
  return dayFmt.format(new Date(t))
}
