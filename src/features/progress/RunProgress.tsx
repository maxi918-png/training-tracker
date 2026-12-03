import { ChevronRight, Footprints, Info, TrendingDown, TrendingUp } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { de } from 'date-fns/locale'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/Feedback'
import { ChipRow } from '../../components/ui/Segmented'
import { Sheet } from '../../components/ui/Sheet'
import { openRunSheet } from '../../data/runSheet'
import { useIndex } from '../../data/useIndex'
import { weekStart, weeklyCounts } from '../../lib/analytics'
import { fmtLongDate, fmtNum, plural } from '../../lib/format'
import {
  classById,
  DISTANCE_CLASSES,
  fmtHm,
  fmtKm,
  fmtKmTotal,
  fmtPace,
  fmtPaceDelta,
  fmtRunTime,
  trendBand,
  trendChange,
  type RunSummary,
  type TrendChange,
} from '../../lib/running'
import { RUN_KINDS } from '../../lib/types'
import { cn } from '../../lib/cn'
import { BarsChart, PaceChart, PaceLegend, type PacePoint } from './charts'

const noon = (iso: string) => new Date(`${iso}T12:00:00`).getTime()
const pct = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, signDisplay: 'always' })

interface Props {
  since: Date | null
  /** Anzahl Wochen für „Kilometer pro Woche“ */
  weeks: number
  initialClass?: string
}

/** Fortschritt → Laufen: Pace-Entwicklung je Distanzklasse, Kilometer pro Woche */
export function RunProgress({ since, weeks, initialClass }: Props) {
  const index = useIndex()
  const a = index.running
  const [cls, setCls] = useState(initialClass ?? 'all')
  const [selected, setSelected] = useState<string | null>(null)
  const [info, setInfo] = useState(false)
  const chartRef = useRef<HTMLElement>(null)
  const sinceMs = since?.getTime() ?? -Infinity

  const runsInRange = useMemo(() => a.runs.filter((s) => noon(s.run.date) >= sinceMs), [a.runs, sinceMs])

  const kmWeeks = useMemo(() => {
    const now = new Date()
    const current = format(weekStart(now), 'yyyy-MM-dd')
    const items = a.runs.map((s) => ({ date: s.run.date, m: s.run.distance_m }))
    return weeklyCounts(items, weeks, now, (i) => i.m / 1000).map((w) => ({
      key: w.weekStart,
      label: format(parseISO(w.weekStart), 'd.M.'),
      value: Math.round(w.value * 10) / 10,
      highlight: w.weekStart === current,
    }))
  }, [a.runs, weeks])

  if (a.runs.length === 0) {
    return (
      <EmptyState
        icon={<Footprints size={30} />}
        title="Noch keine Läufe"
        text="Trag nach dem Joggen Strecke, Zeit und Höhenmeter ein – hier siehst du dann, wie deine Pace auf den einzelnen Distanzen besser wird."
        action={
          <Button size="lg" full icon={<Footprints size={19} />} onClick={() => openRunSheet()}>
            Lauf eintragen
          </Button>
        }
      />
    )
  }

  const classOptions = [
    { value: 'all', label: 'Alle' },
    ...DISTANCE_CLASSES.filter((c) => a.classTrends[c.id]).map((c) => ({ value: c.id, label: c.short })),
  ]
  const active = classOptions.some((o) => o.value === cls) ? cls : 'all'
  const c = active === 'all' ? null : classById(active)!
  const trend = active === 'all' ? a.form : (a.classTrends[active] ?? [])
  const normOf = (s: RunSummary) => (active === 'all' ? s.homePace : s.classPace) ?? s.pace

  // Alle Läufe der Auswahl zählen (auch Intervalle) – der Bestwert kommt nur aus dem Pace-Modell
  const inSelection = runsInRange.filter((s) => active === 'all' || s.cls?.id === active)
  const best = inSelection
    .filter((s) => s.modeled)
    .reduce<RunSummary | null>((b, s) => (!b || normOf(s) < normOf(b) ? s : b), null)
  const km = inSelection.reduce((sum, s) => sum + s.run.distance_m, 0)

  const chartData: PacePoint[] = trend
    .filter((p) => p.x >= sinceMs)
    .map((p) => {
      const s = a.byId.get(p.runId)!
      return {
        x: p.x,
        id: p.runId,
        pace: normOf(s),
        trend: Math.exp(p.mean),
        band: trendBand(p),
        fast: s.run.kind === 'tempo' || s.run.kind === 'race',
        record: s === best,
        outlier: s.outlier,
      }
    })
  const change = trendChange(trend, since)
  const current = trend.length ? Math.exp(trend[trend.length - 1].mean) : null
  const sel = selected ? a.byId.get(selected) : undefined

  const classRows = DISTANCE_CLASSES.map((dc) => {
    const n = runsInRange.filter((s) => s.cls?.id === dc.id).length
    const t = a.classTrends[dc.id]
    return { dc, n, current: t?.length ? Math.exp(t[t.length - 1].mean) : null, change: t ? trendChange(t, since) : null }
  }).filter((r) => r.n > 0 && r.current != null)

  const totalKm = runsInRange.reduce((sum, s) => sum + s.run.distance_m, 0)
  const avgKm = kmWeeks.length ? totalKm / 1000 / kmWeeks.length : 0

  return (
    <>
      <section ref={chartRef} className="card mt-3 scroll-mt-[calc(env(safe-area-inset-top)+64px)] p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[17px] font-bold tracking-tight">Pace-Entwicklung</h2>
          <button
            onClick={() => setInfo(true)}
            className="-my-2 -mr-2 flex h-11 items-center gap-1 px-2 text-[13px] font-semibold text-fg-2 active:text-fg"
          >
            <Info size={16} /> So wird gerechnet
          </button>
        </div>
        <ChipRow
          className="mt-3"
          options={classOptions}
          value={active}
          onChange={(v) => {
            setCls(v)
            setSelected(null)
          }}
        />

        <p className="mt-4 text-[13px] text-fg-3">
          {c ? `${c.name} · ${c.range} · bereinigt auf ${c.short}, flach` : `Alle Läufe · umgerechnet auf ${a.home.short}, flach`}
        </p>
        <div className="mt-1 flex items-end justify-between gap-3">
          <p className="font-display text-[34px] font-bold leading-none tracking-tight">
            {current ? fmtPace(current) : '–'}
            <span className="ml-1 text-[16px] font-semibold text-fg-2">/km</span>
          </p>
          <ChangeBadge change={change} />
        </div>
        <p className="mt-1.5 text-[12.5px] text-fg-3">Aktueller Trend bei lockerem Tempo</p>

        {chartData.length ? (
          <>
            <div className="-mx-2 mt-3">
              <PaceChart
                data={chartData}
                selectedId={selected}
                onSelect={(p) => setSelected(p.id === selected ? null : p.id)}
                label={`Pace-Entwicklung ${c ? c.name : 'aller Läufe'}`}
              />
            </div>
            <PaceLegend
              fast={chartData.some((p) => p.fast)}
              record={chartData.some((p) => p.record)}
              outlier={chartData.some((p) => p.outlier)}
            />
          </>
        ) : (
          <p className="py-8 text-center text-[15px] text-fg-2">In diesem Zeitraum kein Lauf in dieser Klasse.</p>
        )}

        {sel && <SelectedRun s={sel} norm={normOf(sel)} />}

        <div className="mt-4 grid grid-cols-3 gap-2">
          <Tile label="Läufe" value={fmtNum(inSelection.length)} />
          <Tile label="Strecke" value={fmtKmTotal(km)} />
          <Tile label="Bestwert" value={best ? fmtPace(normOf(best)) : '–'} sub={best ? format(parseISO(best.run.date), 'd. MMM', { locale: de }) : undefined} />
        </div>
      </section>

      {classRows.length > 0 && (
        <section className="card mt-3 overflow-hidden">
          <div className="px-5 pb-3 pt-5">
            <h2 className="text-[17px] font-bold tracking-tight">Verbesserung je Distanz</h2>
            <p className="text-[13px] text-fg-3">Trend im gewählten Zeitraum, bereinigt auf die jeweilige Strecke</p>
          </div>
          {classRows.map(({ dc, n, current: cur, change: ch }) => (
            <button
              key={dc.id}
              onClick={() => {
                setCls(dc.id)
                setSelected(null)
                chartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }}
              className="flex min-h-[64px] w-full items-center gap-3 border-t border-line px-5 py-3 text-left active:bg-surface-2"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-semibold">{dc.short}</span>
                <span className="block truncate text-[13px] text-fg-3">
                  {dc.range} · {plural(n, 'Lauf', 'Läufe')}
                </span>
              </span>
              <span className="text-right">
                <span className="font-display block text-[16px] font-semibold">{cur ? `${fmtPace(cur)} /km` : '–'}</span>
                <span
                  className={cn(
                    'block text-[12.5px] font-semibold',
                    ch?.clear && ch.deltaSec < 0 ? 'text-accent-fg' : 'text-fg-3',
                  )}
                >
                  {ch ? changeText(ch) : 'noch kein Trend'}
                </span>
              </span>
              <ChevronRight size={18} className="shrink-0 text-fg-3" />
            </button>
          ))}
        </section>
      )}

      <section className="card mt-3 p-5">
        <h2 className="text-[17px] font-bold tracking-tight">Kilometer pro Woche</h2>
        <p className="text-[14px] text-fg-2">
          {fmtKmTotal(totalKm)} · Ø {fmtNum(Math.round(avgKm * 10) / 10)} km pro Woche
        </p>
        <div className="-mx-2 mt-3">
          <BarsChart
            data={kmWeeks}
            label="Kilometer pro Woche"
            formatValue={(n) => `${fmtNum(n)} km`}
            tooltipTitle={(p) => `Woche ab ${format(parseISO(p.key), 'd. MMMM', { locale: de })}`}
          />
        </div>
      </section>

      <ModelInfo open={info} onClose={() => setInfo(false)} />
    </>
  )
}

/** „12 s schneller“ / „unverändert“, bei unsicherem Trend mit „(Tendenz)“ */
function changeText(ch: TrendChange): string {
  if (Math.round(Math.abs(ch.deltaSec)) === 0) return 'unverändert'
  return `${fmtPaceDelta(ch.deltaSec)} ${ch.deltaSec < 0 ? 'schneller' : 'langsamer'}${ch.clear ? '' : ' (Tendenz)'}`
}

function ChangeBadge({ change }: { change: TrendChange | null }) {
  if (!change)
    return (
      <span className="rounded-[12px] bg-surface-2 px-2.5 py-1.5 text-right text-[12.5px] font-semibold leading-tight text-fg-3">
        Noch kein Trend
        <span className="block font-medium">ab 3 Läufen in 2 Wochen</span>
      </span>
    )
  const faster = change.deltaSec < 0
  const strong = change.clear
  if (Math.round(Math.abs(change.deltaSec)) === 0)
    return (
      <span className="rounded-[12px] bg-surface-2 px-2.5 py-1.5 text-right text-[12.5px] font-semibold leading-tight text-fg-2">
        Unverändert
        <span className="block font-medium text-fg-3">seit {format(change.since, 'd. MMM', { locale: de })}</span>
      </span>
    )
  return (
    <span
      className={cn(
        'flex items-center gap-1.5 rounded-[12px] px-2.5 py-1.5 text-[12.5px] font-semibold leading-tight',
        strong && faster ? 'bg-accent-soft text-accent-fg' : 'bg-surface-2 text-fg-2',
      )}
    >
      {faster ? <TrendingUp size={16} strokeWidth={2.4} /> : <TrendingDown size={16} strokeWidth={2.4} />}
      <span className="text-right">
        {strong ? '' : 'Tendenz: '}
        {fmtPaceDelta(change.deltaSec)} {faster ? 'schneller' : 'langsamer'}
        <span className="block font-medium opacity-80">
          {pct.format(change.pct)} % seit {format(change.since, 'd. MMM', { locale: de })}
        </span>
      </span>
    </span>
  )
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-[16px] bg-surface-2 px-3 py-2.5">
      <p className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-fg-3">{label}</p>
      <p className="font-display mt-0.5 truncate text-[17px] font-semibold tracking-tight">{value}</p>
      {sub && <p className="truncate text-[11.5px] text-fg-3">{sub}</p>}
    </div>
  )
}

function SelectedRun({ s, norm }: { s: RunSummary; norm: number }) {
  const r = s.run
  const kind = RUN_KINDS.find((k) => k.value === r.kind)?.title ?? 'Lauf'
  return (
    <div className="mt-3 flex items-center gap-3 rounded-[16px] bg-surface-2 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] text-fg-3">
          {fmtLongDate(r.date)} · {kind}
        </p>
        <p className="truncate text-[15px] font-semibold">
          {fmtKm(r.distance_m)} in {fmtRunTime(r.duration_s)} · {fmtPace(s.pace)} /km
        </p>
        <p className="text-[13px] text-fg-2">
          bereinigt {fmtPace(norm)} /km
          {r.elevation_gain_m ? ` · ${fmtHm(r.elevation_gain_m)}` : ''}
          {s.outlier ? ' · als Ausreißer gedämpft' : ''}
        </p>
      </div>
      <Button size="sm" variant="secondary" onClick={() => openRunSheet({ runId: r.id })}>
        Öffnen
      </Button>
    </div>
  )
}

const num2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const num1 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

function ModelInfo({ open, onClose }: { open: boolean; onClose: () => void }) {
  const p = useIndex().running.params
  const hillPct = (Math.exp(p.gamma * 0.01) - 1) * 100
  return (
    <Sheet open={open} onClose={onClose} title="So wird gerechnet">
      <div className="flex flex-col gap-4 pb-2 pt-2 text-[15px] leading-relaxed text-fg-2">
        <div>
          <h3 className="mb-1 text-[16px] font-bold text-fg">Distanzklassen</h3>
          <p>
            Die Klassen wachsen jeweils um den Faktor √2 (3 · 5 · 7 · 10 · 15 · 21,1 · 30 · 42,2 km) – so, wie Ausdauer mit der
            Strecke skaliert. Die Grenzen liegen zwischen den Standardstrecken: Ein 10er, den die Uhr mal mit 9,97 und mal mit
            10,03 km misst, bleibt immer in derselben Klasse.
          </p>
        </div>
        <div>
          <h3 className="mb-1 text-[16px] font-bold text-fg">Bereinigte Pace</h3>
          <p>
            Damit 8,6 und 11,8 km fair vergleichbar sind, wird jeder Lauf auf die Referenzstrecke seiner Klasse und auf flaches
            Gelände umgerechnet – mit Werten, die das Modell aus deinen Läufen lernt:
          </p>
          <ul className="mt-2 flex flex-col gap-1.5 rounded-[14px] bg-surface-2 px-4 py-3 text-[14px]">
            <li>
              Ermüdungsfaktor (Riegel): <b className="text-fg">{num2.format(1 + p.beta)}</b>
              <span className="text-fg-3"> · Start 1,06</span>
            </li>
            <li>
              100 Höhenmeter auf 10 km: <b className="text-fg">+{num1.format(hillPct)} %</b> Pace
            </li>
            <li>
              Tempolauf / Wettkampf: <b className="text-fg">{num1.format((Math.exp(p.tempo) - 1) * 100)} %</b> /{' '}
              <b className="text-fg">{num1.format((Math.exp(p.race) - 1) * 100)} %</b> gegenüber locker
            </li>
            <li>
              Schwankung von Lauf zu Lauf: <b className="text-fg">±{num1.format(p.rSd * 100)} %</b>
            </li>
          </ul>
          {!p.tuned && (
            <p className="mt-2 text-[13px] text-fg-3">
              Noch mit Startwerten aus der Laufforschung – ab 10 Läufen stimmt das Modell die Schwankungen auf dich ab.
            </p>
          )}
        </div>
        <div>
          <h3 className="mb-1 text-[16px] font-bold text-fg">Trendlinie</h3>
          <p>
            Ein Kalman-Glätter (Zustandsraummodell) schätzt deine Form über die Zeit: Er folgt echten Veränderungen, lässt sich
            von einzelnen Ausreißern – Ampelstopps, Gegenwind, Lauf mit Freunden – aber kaum beirren und weiß nach langen
            Pausen, dass sich mehr verändert haben kann. Der Schatten zeigt den Bereich, in dem dein wahrer Trend mit 90 %
            Wahrscheinlichkeit liegt. „Verbesserung“ vergleicht Anfang und Ende des Zeitraums; „Tendenz“ heißt: noch nicht sicher.
          </p>
        </div>
        <p className="text-[13px] text-fg-3">
          Intervalle zählen bei den Kilometern mit, aber nicht im Pace-Trend. Läufe unter 2 km und ab 48 km haben keine Klasse.
        </p>
      </div>
    </Sheet>
  )
}
