import { format, formatDistanceToNowStrict, isToday, isYesterday, parseISO } from 'date-fns'
import { de } from 'date-fns/locale'

const num = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 })
const int = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 })
const oneDecimal = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 })

/** 82.5 → "82,5" */
export const fmtNum = (n: number) => num.format(n)

/** 12450 → "12.450" */
export const fmtInt = (n: number) => int.format(Math.round(n))

/** 82.5 → "82,5 kg" */
export const fmtKg = (n: number) => `${num.format(n)} kg`

/** e1RM werden auf 0,5 kg gerundet angezeigt */
export const fmtE1RM = (n: number) => `${oneDecimal.format(Math.round(n * 2) / 2)} kg`

/** Volumen: ab 10 t kompakt in Tonnen */
export const fmtVolume = (kg: number) =>
  kg >= 10000 ? `${oneDecimal.format(kg / 1000)} t` : `${int.format(Math.round(kg))} kg`

/** Eingabe "82,5" oder "82.5" → 82.5 (NaN bei Unsinn) */
export function parseDecimal(input: string): number {
  const cleaned = input.trim().replace(/\s/g, '').replace(',', '.')
  if (cleaned === '' || !/^\d*\.?\d*$/.test(cleaned)) return Number.NaN
  return Number.parseFloat(cleaned)
}

export const todayISO = () => format(new Date(), 'yyyy-MM-dd')

export const toDate = (isoDate: string) => parseISO(isoDate)

/** "Sonntag, 29. November" */
export const fmtLongDate = (isoDate: string) =>
  format(parseISO(isoDate), 'EEEE, d. MMMM', { locale: de })

/** "29.11.2025" */
export const fmtDate = (isoDate: string) => format(parseISO(isoDate), 'dd.MM.yyyy')

/** "29.11." */
export const fmtShortDate = (isoDate: string) => format(parseISO(isoDate), 'dd.MM.')

/** "Heute", "Gestern" oder "Do., 27. Nov." */
export function fmtRelativeDay(isoDate: string): string {
  const d = parseISO(isoDate)
  if (isToday(d)) return 'Heute'
  if (isYesterday(d)) return 'Gestern'
  return format(d, 'EEE, d. MMM', { locale: de })
}

export const fmtAgo = (iso: string) =>
  formatDistanceToNowStrict(parseISO(iso), { locale: de, addSuffix: true })

/** Sekunden → "1:05:09" bzw. "05:09" */
export function fmtClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const pad = (n: number) => n.toString().padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`
}

/** Sekunden → "3:30" (für Einstellungen) */
export function fmtMinSec(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`
}

/** Minuten → "1 h 12 min" bzw. "48 min" */
export function fmtDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  const rest = m % 60
  return rest ? `${h} h ${rest} min` : `${h} h`
}

export function plural(n: number, one: string, many: string) {
  return `${fmtInt(n)} ${n === 1 ? one : many}`
}

export function greeting(date = new Date()): string {
  const h = date.getHours()
  if (h < 5) return 'Gute Nacht'
  if (h < 11) return 'Guten Morgen'
  if (h < 17) return 'Hallo'
  if (h < 22) return 'Guten Abend'
  return 'Gute Nacht'
}
