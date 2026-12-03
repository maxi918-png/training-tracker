import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, Footprints, Route, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { ConfirmSheet, Sheet } from '../../components/ui/Sheet'
import { TextField } from '../../components/ui/TextField'
import { deleteRun, saveRun, sharePost } from '../../data/actions'
import { FeedShareRow } from '../feed/ShareRow'
import { Switch } from '../../components/ui/Switch'
import { useRunSheet } from '../../data/runSheet'
import { useData } from '../../data/store'
import { getIndex, useIndex } from '../../data/useIndex'
import { fmtLongDate, parseDecimal, todayISO } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import {
  classify,
  digitsFromDuration,
  durationFromDigits,
  fmtHm,
  fmtKm,
  fmtPace,
  fmtRunTime,
  formatDurationDigits,
} from '../../lib/running'
import { toast } from '../../lib/toast'
import { RUN_KINDS, type RunKind } from '../../lib/types'
import { cn } from '../../lib/cn'

const speedFmt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 })

/** Lauf eintragen oder bearbeiten – ein Fenster für die ganze App (in der AppShell eingebunden) */
export function RunSheet() {
  const { open, runId, date: presetDate, session, hide } = useRunSheet()
  const index = useIndex()
  const existing = useData((s) => (runId ? s.local.runs[runId] : undefined))

  const [loaded, setLoaded] = useState(-1)
  const [date, setDate] = useState(todayISO())
  const [km, setKm] = useState('')
  const [timeDigits, setTimeDigits] = useState('')
  const [hm, setHm] = useState('')
  const [kind, setKind] = useState<RunKind>('easy')
  const [hr, setHr] = useState('')
  const [rpe, setRpe] = useState<number | null>(null)
  const [notes, setNotes] = useState('')
  const [more, setMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [share, setShare] = useState(false)
  const shareMode = useData((s) => s.local.profile?.share_mode ?? null)

  // Beim Öffnen frisch befüllen (neuer Lauf oder vorhandener zum Bearbeiten)
  if (open && loaded !== session) {
    setLoaded(session)
    setError(null)
    if (existing) {
      setDate(existing.date)
      setKm(String(existing.distance_m / 1000).replace('.', ','))
      setTimeDigits(digitsFromDuration(existing.duration_s))
      setHm(existing.elevation_gain_m != null ? String(existing.elevation_gain_m) : '')
      setKind(existing.kind)
      setHr(existing.avg_heart_rate != null ? String(existing.avg_heart_rate) : '')
      setRpe(existing.rpe)
      setNotes(existing.notes ?? '')
      setMore(existing.kind !== 'easy' || existing.avg_heart_rate != null || existing.rpe != null || Boolean(existing.notes))
    } else {
      setDate(presetDate && presetDate <= todayISO() ? presetDate : todayISO())
      setKm('')
      setTimeDigits('')
      setHm('')
      setKind('easy')
      setHr('')
      setRpe(null)
      setNotes('')
      setMore(false)
      setShare(shareMode === 'auto')
    }
  }

  const distanceM = Math.round(parseDecimal(km) * 1000)
  const duration = durationFromDigits(timeDigits)
  const pace = Number.isFinite(distanceM) && distanceM >= 100 && duration ? duration / (distanceM / 1000) : null
  const cls = Number.isFinite(distanceM) ? classify(distanceM) : null

  // Gewohnte Strecken (Distanz + Höhenmeter) zum schnellen Ausfüllen
  const routes = useMemo(() => {
    const seen = new Set<string>()
    const out: { distance: number; hm: number | null }[] = []
    for (const s of index.running.runs) {
      const key = `${Math.round(s.run.distance_m / 100)}|${s.run.elevation_gain_m ?? ''}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ distance: s.run.distance_m, hm: s.run.elevation_gain_m })
      if (out.length === 3) break
    }
    return out
  }, [index.running.runs])

  const save = () => {
    if (!Number.isFinite(distanceM) || distanceM < 100 || distanceM > 300_000)
      return setError('Bitte gib die Strecke in Kilometern ein, z. B. 8,4.')
    if (duration == null || duration < 30) return setError('Bitte gib die Zeit ein, z. B. 52:13 (Ziffern 5213).')
    const p = duration / (distanceM / 1000)
    if (p < 90 || p > 3600) return setError(`Das wäre eine Pace von ${fmtPace(p)} /km – stimmen Strecke und Zeit?`)
    const hmNum = hm.trim() ? Number(hm) : null
    if (hmNum != null && (!Number.isInteger(hmNum) || hmNum < 0 || hmNum > 10_000))
      return setError('Höhenmeter bitte als ganze Zahl zwischen 0 und 10.000.')
    const hrNum = hr.trim() ? Number(hr) : null
    if (hrNum != null && (!Number.isInteger(hrNum) || hrNum < 30 || hrNum > 240)) return setError('Den Puls bitte als Zahl zwischen 30 und 240.')
    if (date > todayISO()) return setError('Das Datum liegt in der Zukunft.')

    const row = saveRun(
      {
        date,
        distance_m: distanceM,
        duration_s: duration,
        elevation_gain_m: hmNum,
        avg_heart_rate: hrNum,
        rpe,
        kind,
        notes: notes.trim() ? notes.trim().slice(0, 2000) : null,
      },
      existing?.id,
    )
    if (!existing && share) sharePost({ runId: row.id })
    hide()
    const summary = getIndex(useData.getState().local).running.byId.get(row.id)
    const detail = `${fmtKm(row.distance_m)} in ${fmtRunTime(row.duration_s)} · ${fmtPace(p)} /km`
    if (summary?.record && summary.cls && !existing) {
      haptic('success')
      toast.record(`Neuer Bestwert: ${summary.cls.name}!`, `${detail} · bereinigt ${fmtPace(summary.classPace!)} /km`)
    } else {
      haptic('success')
      toast.success(existing ? 'Lauf gespeichert' : 'Lauf eingetragen', detail)
    }
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={hide}
        title={existing ? 'Lauf bearbeiten' : 'Lauf eintragen'}
        description={existing ? fmtLongDate(existing.date) : 'Trag die Werte von deiner Uhr oder App ein.'}
        footer={
          <div className={cn('grid gap-2.5', existing ? 'grid-cols-[auto_1fr]' : 'grid-cols-1')}>
            {existing && (
              <Button variant="danger" size="lg" icon={<Trash2 size={19} />} onClick={() => setConfirmDelete(true)} aria-label="Lauf löschen" />
            )}
            <Button size="lg" full icon={<Footprints size={19} />} onClick={save}>
              {existing ? 'Speichern' : 'Lauf speichern'}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4 pt-3">
          {!existing && routes.length > 0 && (
            <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5" aria-label="Gewohnte Strecken">
              {routes.map((r) => (
                <button
                  key={`${r.distance}-${r.hm}`}
                  type="button"
                  onClick={() => {
                    haptic()
                    setKm(String(Math.round(r.distance / 10) / 100).replace('.', ','))
                    setHm(r.hm != null ? String(r.hm) : '')
                    setError(null)
                  }}
                  className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-3.5 text-[14px] font-semibold text-fg-2 active:bg-surface-3"
                >
                  <Route size={15} />
                  {fmtKm(r.distance)}
                  {r.hm ? ` · ${fmtHm(r.hm)}` : ''}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Strecke in km"
              value={km}
              inputMode="decimal"
              placeholder="8,4"
              autoComplete="off"
              enterKeyHint="next"
              onChange={(e) => {
                setKm(e.target.value.replace(/[^\d.,]/g, '').slice(0, 7))
                setError(null)
              }}
            />
            <TextField
              label="Zeit"
              value={formatDurationDigits(timeDigits)}
              inputMode="numeric"
              placeholder="52:13"
              autoComplete="off"
              enterKeyHint="next"
              onChange={(e) => {
                setTimeDigits(e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 6))
                setError(null)
              }}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Höhenmeter ↑"
              value={hm}
              inputMode="numeric"
              placeholder="optional"
              autoComplete="off"
              onChange={(e) => {
                setHm(e.target.value.replace(/\D/g, '').slice(0, 5))
                setError(null)
              }}
            />
            <div>
              <label htmlFor="run-date" className="mb-1.5 block px-1 text-[13px] font-medium text-fg-2">
                Datum
              </label>
              <input
                id="run-date"
                type="date"
                value={date}
                max={todayISO()}
                onChange={(e) => setDate(e.target.value || todayISO())}
                className="h-14 w-full rounded-[16px] bg-surface-2 px-4 text-[16px] font-semibold outline-none focus:ring-2 focus:ring-accent-fg/60"
              />
            </div>
          </div>

          {/* Sofortige Rückmeldung */}
          <div className="flex min-h-[52px] items-center gap-3 rounded-[16px] bg-accent-soft px-4 py-2.5" aria-live="polite">
            {pace ? (
              <>
                <span className="font-display text-[22px] font-bold tracking-tight text-accent-fg">{fmtPace(pace)}</span>
                <span className="text-[14px] font-medium text-fg-2">
                  /km · {speedFmt.format((distanceM / duration!) * 3.6)} km/h
                  {cls ? ` · ${cls.name}` : ''}
                </span>
              </>
            ) : (
              <span className="text-[14px] text-fg-2">Pace und Distanzklasse erscheinen hier, sobald Strecke und Zeit stehen.</span>
            )}
          </div>

          {error && <p className="-mt-1 px-1 text-[14px] text-danger">{error}</p>}

          {existing ? (
            <FeedShareRow runId={existing.id} />
          ) : (
            shareMode != null && (
              <div className="flex items-center gap-3 rounded-[16px] bg-surface-2 py-1 pl-4 pr-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold">Im Feed teilen</span>
                  <span className="block text-[12.5px] text-fg-3">Freunde sehen Strecke, Zeit und Pace</span>
                </span>
                <Switch checked={share} onChange={setShare} label="Im Feed teilen" />
              </div>
            )
          )}

          <button
            type="button"
            onClick={() => setMore((m) => !m)}
            aria-expanded={more}
            className="-mb-2 flex h-11 items-center gap-1.5 self-start px-1 text-[15px] font-semibold text-fg-2"
          >
            Mehr Angaben <span className="font-normal text-fg-3">(Art, Puls, Anstrengung, Notiz)</span>
            <ChevronDown size={17} className={cn('transition-transform', more && 'rotate-180')} />
          </button>
          <AnimatePresence initial={false}>
            {more && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden"
              >
                <div className="flex flex-col gap-4 pb-1 pt-1">
                  <div>
                    <p className="mb-2 px-1 text-[13px] font-medium text-fg-2">Art des Laufs</p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {RUN_KINDS.map((k) => (
                        <button
                          key={k.value}
                          type="button"
                          onClick={() => {
                            haptic()
                            setKind(k.value)
                          }}
                          aria-pressed={kind === k.value}
                          className={cn(
                            'h-11 rounded-[13px] text-[14px] font-semibold transition-colors',
                            kind === k.value ? 'bg-fg text-bg' : 'bg-surface-2 text-fg-2',
                          )}
                        >
                          {k.label}
                        </button>
                      ))}
                    </div>
                    {kind === 'interval' && (
                      <p className="mt-1.5 px-1 text-[12.5px] text-fg-3">
                        Intervalle zählen bei den Kilometern mit, aber nicht im Pace-Trend – die Pausen verfälschen den Schnitt.
                      </p>
                    )}
                  </div>
                  <TextField
                    label="Puls Ø (bpm)"
                    value={hr}
                    inputMode="numeric"
                    placeholder="optional"
                    autoComplete="off"
                    onChange={(e) => {
                      setHr(e.target.value.replace(/\D/g, '').slice(0, 3))
                      setError(null)
                    }}
                  />
                  <div>
                    <p className="mb-2 px-1 text-[13px] font-medium text-fg-2">
                      Anstrengung {rpe != null && <span className="font-semibold text-fg">{rpe}</span>}
                      <span className="font-normal text-fg-3"> · 1 sehr leicht – 10 maximal</span>
                    </p>
                    <div className="grid grid-cols-10 gap-1">
                      {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => {
                            haptic()
                            setRpe(rpe === v ? null : v)
                          }}
                          aria-pressed={rpe === v}
                          aria-label={`Anstrengung ${v}`}
                          className={cn(
                            'font-display h-11 rounded-[11px] text-[15px] font-semibold transition-colors',
                            rpe === v ? 'bg-fg text-bg' : 'bg-surface-2 text-fg-2',
                          )}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label htmlFor="run-notes" className="mb-1.5 block px-1 text-[13px] font-medium text-fg-2">
                      Notiz
                    </label>
                    <textarea
                      id="run-notes"
                      value={notes}
                      maxLength={2000}
                      rows={2}
                      placeholder="z. B. Strecke, Wetter, Gefühl"
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full resize-none rounded-[16px] bg-surface-2 px-4 py-3 text-[16px] outline-none focus:ring-2 focus:ring-accent-fg/60"
                    />
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </Sheet>

      <ConfirmSheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Lauf löschen?"
        message={existing ? `${fmtKm(existing.distance_m)} am ${fmtLongDate(existing.date)} werden endgültig gelöscht.` : ''}
        confirmLabel="Löschen"
        destructive
        onConfirm={() => {
          if (existing) deleteRun(existing.id)
          hide()
          toast.info('Lauf gelöscht')
        }}
      />
    </>
  )
}
