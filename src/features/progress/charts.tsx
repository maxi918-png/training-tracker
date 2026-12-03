import { useId, type ReactNode } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts'
import { format } from 'date-fns'
import { de } from 'date-fns/locale'
import { Trophy } from 'lucide-react'
import { subMonths, subWeeks } from 'date-fns'
import { fmtPace } from '../../lib/running'

/* ------------------------------------------------------------------ */
/*  Zeitraum                                                           */
/* ------------------------------------------------------------------ */

export type Range = '4w' | '3m' | '6m' | '1y' | 'all'

export const RANGE_OPTIONS: { value: Range; label: string }[] = [
  { value: '4w', label: '4 W' },
  { value: '3m', label: '3 M' },
  { value: '6m', label: '6 M' },
  { value: '1y', label: '1 J' },
  { value: 'all', label: 'Alles' },
]

export function rangeStart(range: Range, now = new Date()): Date | null {
  switch (range) {
    case '4w':
      return subWeeks(now, 4)
    case '3m':
      return subMonths(now, 3)
    case '6m':
      return subMonths(now, 6)
    case '1y':
      return subMonths(now, 12)
    default:
      return null
  }
}

/* ------------------------------------------------------------------ */
/*  Gemeinsamer Stil                                                   */
/* ------------------------------------------------------------------ */

const axisTick = { fill: 'var(--fg-3)', fontSize: 11, fontWeight: 500 }

function TooltipBox({ title, value, pr }: { title: string; value: string; pr?: boolean }) {
  return (
    <div className="pointer-events-none rounded-[14px] bg-surface px-3 py-2 shadow-float ring-1 ring-line-strong">
      <p className="text-[12px] font-medium text-fg-3">{title}</p>
      <p className="font-display text-[16px] font-semibold text-fg">{value}</p>
      {pr && (
        <p className="mt-0.5 flex items-center gap-1 text-[12px] font-semibold text-fg-2">
          <Trophy size={12} className="text-gold" /> Rekord
        </p>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Verlauf einer Kennzahl (Fläche mit weicher Linie)                  */
/* ------------------------------------------------------------------ */

export interface TrendPoint {
  /** Zeitstempel (ms) */
  x: number
  y: number
  pr: boolean
  id: string
}

interface TrendProps {
  data: TrendPoint[]
  formatValue: (n: number) => string
  formatTick?: (n: number) => string
  selectedId?: string | null
  onSelect?: (p: TrendPoint) => void
  label: string
}

/** Bereich und „runde“ Achsenwerte (höchstens 5 Ticks) */
function niceScale(values: number[]): { domain: [number, number]; ticks: number[] } {
  if (!values.length) return { domain: [0, 1], ticks: [0, 1] }
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = Math.max(max - min, max * 0.08, 1)
  const steps = [1, 2, 2.5, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000]
  let step = steps[steps.length - 1]
  for (const st of steps) {
    const lo = Math.floor((min - span * 0.12) / st) * st
    const hi = Math.ceil((max + span * 0.08) / st) * st
    if ((hi - lo) / st <= 4) {
      step = st
      break
    }
  }
  const lo = Math.max(0, Math.floor((min - span * 0.12) / step) * step)
  let hi = Math.ceil((max + span * 0.08) / step) * step
  if (hi <= lo) hi = lo + step
  const ticks: number[] = []
  for (let t = lo; t <= hi + 1e-9; t += step) ticks.push(Math.round(t * 100) / 100)
  return { domain: [lo, hi], ticks }
}

export function TrendChart({ data, formatValue, formatTick, selectedId, onSelect, label }: TrendProps) {
  const gid = useId().replace(/:/g, '')
  const { domain, ticks } = niceScale(data.map((d) => d.y))
  const spanDays = data.length > 1 ? (data[data.length - 1].x - data[0].x) / 86_400_000 : 0

  return (
    <div className="h-[230px] w-full select-none" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 12, right: 10, bottom: 0, left: 0 }}
          onClick={(state) => {
            const i = Number(state?.activeTooltipIndex)
            if (Number.isFinite(i) && data[i]) onSelect?.(data[i])
          }}
        >
          <defs>
            <linearGradient id={`fill-${gid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.28} />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeWidth={1} />
          <XAxis
            dataKey="x"
            type="number"
            scale="time"
            domain={['dataMin', 'dataMax']}
            tickFormatter={(v: number) => format(v, spanDays > 300 ? 'MMM yy' : 'd. MMM', { locale: de })}
            tick={axisTick}
            axisLine={false}
            tickLine={false}
            minTickGap={28}
            tickMargin={8}
            padding={{ left: 8, right: 8 }}
          />
          <YAxis
            domain={domain}
            ticks={ticks}
            interval={0}
            tick={axisTick}
            axisLine={false}
            tickLine={false}
            width={44}
            tickFormatter={formatTick ?? ((v: number) => v.toLocaleString('de-DE'))}
          />
          <Tooltip
            cursor={{ stroke: 'var(--line-strong)', strokeWidth: 1 }}
            content={({ active, payload }: TooltipContentProps) => {
              const p = payload?.[0]?.payload as TrendPoint | undefined
              if (!active || !p) return null
              return <TooltipBox title={format(p.x, 'EEEE, d. MMM yyyy', { locale: de })} value={formatValue(p.y)} pr={p.pr} />
            }}
          />
          <Area
            type="monotone"
            dataKey="y"
            stroke="var(--accent-fg)"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill={`url(#fill-${gid})`}
            isAnimationActive
            animationDuration={700}
            animationEasing="ease-out"
            activeDot={{ r: 6, fill: 'var(--accent-fg)', stroke: 'var(--surface)', strokeWidth: 2 }}
            dot={(props: { cx?: number; cy?: number; index?: number }) => {
              const p = data[props.index ?? -1]
              const key = `dot-${props.index}`
              if (!p || props.cx == null || props.cy == null) return <g key={key} />
              const selected = p.id === selectedId
              // Rekorde: hohler Ring (Form statt nur Farbe), Auswahl: gefüllter Punkt
              if (p.pr || selected) {
                return (
                  <g key={key}>
                    <circle cx={props.cx} cy={props.cy} r={selected ? 7 : 5.5} fill="var(--surface)" />
                    <circle
                      cx={props.cx}
                      cy={props.cy}
                      r={selected ? 7 : 5.5}
                      fill={selected ? 'var(--accent-fg)' : 'var(--surface)'}
                      stroke="var(--accent-fg)"
                      strokeWidth={2.5}
                    />
                  </g>
                )
              }
              return data.length <= 24 ? (
                <circle key={key} cx={props.cx} cy={props.cy} r={3} fill="var(--accent-fg)" stroke="var(--surface)" strokeWidth={2} />
              ) : (
                <g key={key} />
              )
            }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Säulen (z. B. Trainings pro Woche, Volumen pro Woche)              */
/* ------------------------------------------------------------------ */

export interface BarPoint {
  key: string
  label: string
  value: number
  highlight?: boolean
}

interface BarsProps {
  data: BarPoint[]
  formatValue: (n: number) => string
  formatTick?: (n: number) => string
  goal?: number
  label: string
  height?: number
  allowDecimals?: boolean
  onSelect?: (p: BarPoint) => void
  tooltipTitle?: (p: BarPoint) => string
}

export function BarsChart({ data, formatValue, formatTick, goal, label, height = 190, allowDecimals = true, onSelect, tooltipTitle }: BarsProps) {
  return (
    <div className="w-full select-none" style={{ height }} role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 12, right: 6, bottom: 0, left: 0 }}
          barCategoryGap="22%"
          onClick={(state) => {
            const i = Number(state?.activeTooltipIndex)
            if (Number.isFinite(i) && data[i]) onSelect?.(data[i])
          }}
        >
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeWidth={1} />
          <XAxis
            dataKey="label"
            tick={axisTick}
            axisLine={false}
            tickLine={false}
            interval="preserveStartEnd"
            minTickGap={16}
            tickMargin={8}
          />
          <YAxis
            tick={axisTick}
            axisLine={false}
            tickLine={false}
            width={44}
            tickCount={4}
            allowDecimals={allowDecimals}
            tickFormatter={formatTick ?? ((v: number) => v.toLocaleString('de-DE'))}
          />
          {goal != null && goal > 0 && (
            <ReferenceLine y={goal} stroke="var(--fg-2)" strokeWidth={1} ifOverflow="extendDomain" />
          )}
          <Tooltip
            cursor={{ fill: 'var(--line)' }}
            content={({ active, payload }: TooltipContentProps) => {
              const p = payload?.[0]?.payload as BarPoint | undefined
              if (!active || !p) return null
              return <TooltipBox title={tooltipTitle ? tooltipTitle(p) : p.label} value={formatValue(p.value)} />
            }}
          />
          <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive animationDuration={600}>
            {data.map((d) => (
              <Cell key={d.key} fill={d.highlight ? 'var(--accent-fg)' : 'color-mix(in srgb, var(--accent-fg) 55%, transparent)'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Mini-Verlauf für Listen                                            */
/* ------------------------------------------------------------------ */

export function Sparkline({ values, width = 72, height = 28 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <div style={{ width, height }} />
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const pts = values.map((v, i) => [(i / (values.length - 1)) * (width - 4) + 2, height - 3 - ((v - min) / span) * (height - 6)])
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const [lx, ly] = pts[pts.length - 1]
  return (
    <svg width={width} height={height} aria-hidden className="shrink-0 overflow-visible">
      <path d={d} fill="none" stroke="var(--accent-fg)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={lx} cy={ly} r={3.5} fill="var(--accent-fg)" stroke="var(--surface)" strokeWidth={2} />
    </svg>
  )
}

/** Horizontale Balken mit Beschriftung (z. B. Volumen pro Muskelgruppe) */
export function HBarList({ items }: { items: { label: string; value: number; display: string }[] }) {
  const max = Math.max(...items.map((i) => i.value), 1)
  return (
    <ul className="flex flex-col gap-3">
      {items.map((i) => (
        <li key={i.label}>
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <span className="text-[14px] font-semibold">{i.label}</span>
            <span className="font-display text-[14px] font-semibold text-fg-2">{i.display}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full bg-accent-fg transition-[width] duration-700 ease-out"
              style={{ width: `${Math.max(2, (i.value / max) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}

/* ------------------------------------------------------------------ */
/*  Pace-Verlauf (Laufen): Läufe als Punkte, Trend als Linie,           */
/*  Unsicherheit als Band. Schneller = weiter oben.                    */
/* ------------------------------------------------------------------ */

export interface PacePoint {
  /** Zeitstempel (ms) */
  x: number
  id: string
  /** bereinigte Pace des Laufs in s/km */
  pace: number
  /** Trend in s/km */
  trend: number
  /** 90-%-Band des Trends [schneller, langsamer] */
  band: [number, number]
  /** Tempolauf oder Wettkampf */
  fast: boolean
  record: boolean
  outlier: boolean
}

/** „Runde“ Pace-Achse in 5-s- bis 5-min-Schritten, höchstens 6 Ticks */
export function paceScale(values: number[]): { domain: [number, number]; ticks: number[] } {
  const v = values.filter((x) => Number.isFinite(x))
  if (!v.length) return { domain: [240, 420], ticks: [240, 300, 360, 420] }
  const min = Math.min(...v)
  const max = Math.max(...v)
  const span = Math.max(max - min, 20)
  const steps = [5, 10, 15, 20, 30, 60, 120, 300]
  let step = steps[steps.length - 1]
  for (const st of steps) {
    const lo = Math.floor((min - span * 0.08) / st) * st
    const hi = Math.ceil((max + span * 0.08) / st) * st
    if ((hi - lo) / st <= 5) {
      step = st
      break
    }
  }
  const lo = Math.max(0, Math.floor((min - span * 0.08) / step) * step)
  const hi = Math.ceil((max + span * 0.08) / step) * step
  const ticks: number[] = []
  for (let t = lo; t <= hi + 1e-9; t += step) ticks.push(t)
  return { domain: [lo, hi], ticks }
}

function PaceGlyph({ cx, cy, p, selected }: { cx: number; cy: number; p: PacePoint; selected: boolean }) {
  if (selected)
    return <circle cx={cx} cy={cy} r={7} fill="var(--accent-fg)" stroke="var(--surface)" strokeWidth={2.5} />
  if (p.record)
    return (
      <g>
        <circle cx={cx} cy={cy} r={5.5} fill="var(--surface)" />
        <circle cx={cx} cy={cy} r={5.5} fill="var(--surface)" stroke="var(--accent-fg)" strokeWidth={2.5} />
      </g>
    )
  if (p.outlier) return <circle cx={cx} cy={cy} r={3.5} fill="var(--surface)" stroke="var(--fg-3)" strokeWidth={1.5} />
  const fill = 'color-mix(in srgb, var(--accent-fg) 70%, transparent)'
  if (p.fast)
    return (
      <path
        d={`M${cx},${cy - 5.5} L${cx + 5.5},${cy} L${cx},${cy + 5.5} L${cx - 5.5},${cy} Z`}
        fill={fill}
        stroke="var(--surface)"
        strokeWidth={1.5}
      />
    )
  return <circle cx={cx} cy={cy} r={4} fill={fill} stroke="var(--surface)" strokeWidth={1.5} />
}

export function PaceChart({
  data,
  selectedId,
  onSelect,
  label,
}: {
  data: PacePoint[]
  selectedId?: string | null
  onSelect?: (p: PacePoint) => void
  label: string
}) {
  const { domain, ticks } = paceScale(data.flatMap((d) => [d.pace, d.band[0], d.band[1]]))
  const spanDays = data.length > 1 ? (data[data.length - 1].x - data[0].x) / 86_400_000 : 0

  return (
    <div className="relative h-[240px] w-full select-none" role="img" aria-label={label}>
      <span className="pointer-events-none absolute left-[46px] top-0 text-[10.5px] font-semibold text-fg-3">↑ schneller</span>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={data}
          margin={{ top: 22, right: 10, bottom: 0, left: 0 }}
          onClick={(state) => {
            const i = Number(state?.activeTooltipIndex)
            if (Number.isFinite(i) && data[i]) onSelect?.(data[i])
          }}
        >
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeWidth={1} />
          <XAxis
            dataKey="x"
            type="number"
            scale="time"
            domain={['dataMin', 'dataMax']}
            tickFormatter={(v: number) => format(v, spanDays > 300 ? 'MMM yy' : 'd. MMM', { locale: de })}
            tick={axisTick}
            axisLine={false}
            tickLine={false}
            minTickGap={28}
            tickMargin={8}
            padding={{ left: 10, right: 10 }}
          />
          <YAxis
            reversed
            domain={domain}
            ticks={ticks}
            interval={0}
            tick={axisTick}
            axisLine={false}
            tickLine={false}
            width={40}
            tickFormatter={(v: number) => fmtPace(v)}
          />
          <Tooltip
            cursor={{ stroke: 'var(--line-strong)', strokeWidth: 1 }}
            content={({ active, payload }: TooltipContentProps) => {
              const p = payload?.[0]?.payload as PacePoint | undefined
              if (!active || !p) return null
              return (
                <div className="pointer-events-none rounded-[14px] bg-surface px-3 py-2 shadow-float ring-1 ring-line-strong">
                  <p className="text-[12px] font-medium text-fg-3">{format(p.x, 'EEEE, d. MMM yyyy', { locale: de })}</p>
                  <p className="font-display text-[16px] font-semibold text-fg">{fmtPace(p.pace)} /km</p>
                  <p className="text-[12px] text-fg-2">Trend {fmtPace(p.trend)} /km</p>
                  {p.record && (
                    <p className="mt-0.5 flex items-center gap-1 text-[12px] font-semibold text-fg-2">
                      <Trophy size={12} className="text-gold" /> Bestwert
                    </p>
                  )}
                </div>
              )
            }}
          />
          <Area
            dataKey="band"
            type="monotoneX"
            stroke="none"
            fill="var(--accent)"
            fillOpacity={0.2}
            isAnimationActive={false}
            activeDot={false}
          />
          <Line
            dataKey="trend"
            type="monotoneX"
            stroke="var(--accent-fg)"
            strokeWidth={2}
            strokeLinecap="round"
            dot={false}
            activeDot={false}
            isAnimationActive
            animationDuration={600}
          />
          <Line
            dataKey="pace"
            stroke="none"
            isAnimationActive={false}
            activeDot={false}
            dot={(props: { cx?: number; cy?: number; index?: number }) => {
              const p = data[props.index ?? -1]
              const key = `pace-${props.index}`
              if (!p || props.cx == null || props.cy == null) return <g key={key} />
              return (
                <g key={key}>
                  <PaceGlyph cx={props.cx} cy={props.cy} p={p} selected={p.id === selectedId} />
                </g>
              )
            }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Legende zum Pace-Verlauf – zeigt nur, was im Diagramm vorkommt */
export function PaceLegend({ fast, record, outlier }: { fast: boolean; record: boolean; outlier: boolean }) {
  const item = (glyph: ReactNode, text: string) => (
    <span className="flex items-center gap-1.5">
      <svg width="16" height="12" aria-hidden className="shrink-0 overflow-visible">
        {glyph}
      </svg>
      {text}
    </span>
  )
  const fill = 'color-mix(in srgb, var(--accent-fg) 70%, transparent)'
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 px-1 text-[12px] font-medium text-fg-2">
      {item(<circle cx="8" cy="6" r="4" fill={fill} />, 'Lauf')}
      {fast && item(<path d="M8,0.5 L13.5,6 L8,11.5 L2.5,6 Z" fill={fill} />, 'Tempo/Wettkampf')}
      {record && item(<circle cx="8" cy="6" r="4.5" fill="none" stroke="var(--accent-fg)" strokeWidth="2.2" />, 'Bestwert')}
      {outlier && item(<circle cx="8" cy="6" r="3.5" fill="none" stroke="var(--fg-3)" strokeWidth="1.5" />, 'gedämpfter Ausreißer')}
      {item(<line x1="1" y1="6" x2="15" y2="6" stroke="var(--accent-fg)" strokeWidth="2" strokeLinecap="round" />, 'Trend')}
      {item(<rect x="1" y="1" width="14" height="10" rx="2" fill="var(--accent)" fillOpacity="0.28" />, 'Unsicherheit')}
    </div>
  )
}
