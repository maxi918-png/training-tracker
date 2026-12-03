import { AnimatePresence, motion } from 'motion/react'
import { ChartLine, ChevronRight, SearchX, TrendingDown, TrendingUp, Trophy } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { format, parseISO } from 'date-fns'
import { de } from 'date-fns/locale'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { CardSkeleton, EmptyState } from '../../components/ui/Feedback'
import { ChipRow, Segmented } from '../../components/ui/Segmented'
import { useData } from '../../data/store'
import { useIndex, useReady } from '../../data/useIndex'
import { weekKey, type SessionStat } from '../../lib/analytics'
import { fmtDate, fmtE1RM, fmtInt, fmtKg, fmtNum, fmtShortDate, fmtVolume, plural } from '../../lib/format'
import { cn } from '../../lib/cn'
import { weightLabel } from '../workout/SetRow'
import { BarsChart, RANGE_OPTIONS, rangeStart, TrendChart, type TrendPoint } from './charts'
import { useRange } from './ProgressPage'

type Metric = 'weight' | 'e1rm' | 'volume' | 'reps'

const METRIC_LABEL: Record<Metric, string> = {
  weight: 'Schwerstes Gewicht',
  e1rm: 'Geschätztes 1RM',
  volume: 'Volumen',
  reps: 'Meiste Wiederholungen',
}

function metricValue(s: SessionStat, m: Metric) {
  return m === 'weight' ? s.maxWeight : m === 'e1rm' ? s.bestE1RM : m === 'volume' ? s.volume : s.maxReps
}

export default function ExerciseProgressPage() {
  const { exerciseId } = useParams()
  const ready = useReady()
  const index = useIndex()
  const navigate = useNavigate()
  const exercise = useData((s) => (exerciseId ? s.local.exercises[exerciseId] : undefined))
  const history = exerciseId ? index.histories.get(exerciseId) : undefined
  const bodyweightOnly = Boolean(exercise?.is_bodyweight && (history?.best.weight?.value ?? 0) === 0)
  // Mit eingetragenem Körpergewicht ergibt das Volumen auch ohne Zusatzgewicht Sinn
  const showVolume = !bodyweightOnly || index.bodyWeight > 0

  const [range, setRange] = useRange('satzbuch-range-exercise')
  const [metricChoice, setMetric] = useState<Metric>(bodyweightOnly ? 'reps' : 'weight')
  const allowedMetrics: Metric[] = [
    ...(bodyweightOnly ? [] : (['weight', 'e1rm'] as Metric[])),
    ...(exercise?.is_bodyweight ? (['reps'] as Metric[]) : []),
    ...(showVolume ? (['volume'] as Metric[]) : []),
  ]
  // Falls die gewählte Kennzahl wegfällt (z. B. Körpergewicht entfernt): erste verfügbare nehmen
  const metric = allowedMetrics.includes(metricChoice) ? metricChoice : (allowedMetrics[0] ?? 'reps')
  const [volumeMode, setVolumeMode] = useState<'session' | 'week'>('session')
  const [selected, setSelected] = useState<string | null>(null)

  const since = rangeStart(range)
  const sessions = useMemo(
    () => (history?.sessions ?? []).filter((s) => !since || parseISO(s.date) >= since),
    [history, since],
  )

  const points: TrendPoint[] = useMemo(() => {
    // Mehrere Trainings am selben Tag leicht versetzen, damit sich die Punkte nicht verdecken
    const perDay = new Map<string, number>()
    return sessions.map((s) => {
      const n = perDay.get(s.date) ?? 0
      perDay.set(s.date, n + 1)
      return {
        x: parseISO(s.date).getTime() + (12 + n * 3) * 3_600_000,
        y: Math.round(metricValue(s, metric) * 10) / 10,
        pr: metric === 'weight' ? s.pr.weight : metric === 'e1rm' ? s.pr.e1rm : metric === 'volume' ? s.pr.volume : s.pr.reps,
        id: s.workoutId,
      }
    })
  }, [sessions, metric])

  const weekly = useMemo(() => {
    const map = new Map<string, number>()
    for (const s of sessions) map.set(weekKey(s.date), (map.get(weekKey(s.date)) ?? 0) + s.volume)
    return [...map.entries()].map(([k, v]) => ({ key: k, label: format(parseISO(k), 'd.M.'), value: Math.round(v) }))
  }, [sessions])

  if (!ready) {
    return (
      <Page title="Fortschritt" backTo="/fortschritt">
        <CardSkeleton lines={5} />
      </Page>
    )
  }

  if (!exercise) {
    return (
      <Page title="Übung" backTo="/fortschritt">
        <EmptyState icon={<SearchX size={30} />} title="Übung nicht gefunden" />
      </Page>
    )
  }

  if (!history) {
    return (
      <Page title={exercise.name} eyebrow={exercise.muscle_group} backTo="/fortschritt">
        <EmptyState
          icon={<ChartLine size={30} />}
          title="Noch keine Daten"
          text="Sobald du diese Übung trainierst, siehst du hier deinen Fortschritt."
          action={
            <Button full onClick={() => navigate('/training')}>
              Zum Training
            </Button>
          }
        />
      </Page>
    )
  }

  const fmt = (n: number) =>
    metric === 'reps' ? plural(n, 'Wiederholung', 'Wiederholungen') : metric === 'volume' ? fmtVolume(n) : metric === 'e1rm' ? fmtE1RM(n) : fmtKg(n)
  const tick = (n: number) => (metric === 'volume' && n >= 10000 ? `${fmtNum(n / 1000)} t` : fmtNum(n))

  const first = points[0]
  const last = points[points.length - 1]
  const delta = first && last && points.length > 1 ? last.y - first.y : 0
  const selectedSession = sessions.find((s) => s.workoutId === (selected ?? last?.id))
  const metricOptions: { value: Metric; label: string }[] = [
    ...(bodyweightOnly ? [] : [{ value: 'weight' as Metric, label: 'Gewicht' }, { value: 'e1rm' as Metric, label: '1RM' }]),
    ...(exercise.is_bodyweight ? [{ value: 'reps' as Metric, label: 'Wdh.' }] : []),
    ...(showVolume ? [{ value: 'volume' as Metric, label: 'Volumen' }] : []),
  ]

  return (
    <Page title={exercise.name} eyebrow={exercise.muscle_group} backTo="/fortschritt">
      {/* Rekorde */}
      <div className="mt-2 grid grid-cols-2 gap-2.5">
        {history.best.weight && !bodyweightOnly && (
          <RecordTile
            label={exercise.is_bodyweight ? 'Max. Zusatzgewicht' : 'Schwerstes Gewicht'}
            value={fmtKg(history.best.weight.value)}
            sub={`× ${history.best.weight.reps} · ${fmtShortDate(history.best.weight.date)}`}
            to={`/verlauf/${history.best.weight.workoutId}`}
          />
        )}
        {history.best.e1rm && !bodyweightOnly && (
          <RecordTile
            label="Bestes 1RM"
            value={fmtE1RM(history.best.e1rm.value)}
            sub={`${fmtNum(history.best.e1rm.weight)} × ${history.best.e1rm.reps} · ${fmtShortDate(history.best.e1rm.date)}`}
            to={`/verlauf/${history.best.e1rm.workoutId}`}
          />
        )}
        {exercise.is_bodyweight && history.best.reps && (
          <RecordTile
            label="Meiste Wiederholungen"
            value={`${history.best.reps.value}`}
            sub={`${weightLabel(history.best.reps.weight, true)} · ${fmtShortDate(history.best.reps.date)}`}
            to={`/verlauf/${history.best.reps.workoutId}`}
          />
        )}
        {history.best.volume && showVolume && (
          <RecordTile
            label="Max. Volumen"
            value={fmtVolume(history.best.volume.value)}
            sub={`in einem Training · ${fmtShortDate(history.best.volume.date)}`}
            to={`/verlauf/${history.best.volume.workoutId}`}
          />
        )}
        <RecordTile label="Einheiten" value={fmtInt(history.sessions.length)} sub={`seit ${fmtDate(history.sessions[0].date)}`} plain />
      </div>

      {/* Diagramm */}
      <section className="card mt-4 p-5">
        <Segmented options={metricOptions} value={metric} onChange={(m) => setMetric(m)} ariaLabel="Kennzahl" />
        <ChipRow options={RANGE_OPTIONS} value={range} onChange={setRange} className="mt-3" />

        {metric === 'volume' && (
          <div className="mt-3 flex gap-2">
            {(['session', 'week'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setVolumeMode(m)}
                aria-pressed={volumeMode === m}
                className={cn(
                  'h-9 rounded-full px-3.5 text-[13px] font-semibold',
                  volumeMode === m ? 'bg-accent-soft text-accent-fg' : 'text-fg-3',
                )}
              >
                {m === 'session' ? 'Pro Training' : 'Pro Woche'}
              </button>
            ))}
          </div>
        )}

        <div className="mt-5">
          <p className="text-[13px] font-semibold text-fg-3">
            {METRIC_LABEL[metric]}
            {metric === 'volume' && (volumeMode === 'week' ? ' pro Woche' : ' pro Training')}
          </p>
          {last ? (
            <div className="flex items-baseline gap-3">
              <p className="font-display text-[34px] font-bold tracking-tight">
                {metric === 'volume' && volumeMode === 'week' ? fmtVolume(weekly[weekly.length - 1]?.value ?? 0) : fmt(last.y)}
              </p>
              {points.length > 1 && delta !== 0 && !(metric === 'volume' && volumeMode === 'week') && (
                <p className={cn('flex items-center gap-1 text-[14px] font-semibold', delta > 0 ? 'text-accent-fg' : 'text-fg-2')}>
                  {delta > 0 ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
                  {delta > 0 ? '+' : '−'}
                  {metric === 'volume' ? fmtVolume(Math.abs(delta)) : metric === 'reps' ? fmtNum(Math.abs(delta)) : fmtKg(Math.abs(delta))}
                  <span className="font-medium text-fg-3">seit {fmtShortDate(sessions[0].date)}</span>
                </p>
              )}
            </div>
          ) : (
            <p className="mt-1 text-[15px] text-fg-2">Kein Training in diesem Zeitraum.</p>
          )}
        </div>

        {points.length > 0 && (
          <div className="-mx-3 mt-3">
            {metric === 'volume' && volumeMode === 'week' ? (
              <BarsChart
                data={weekly.map((w, i) => ({ ...w, highlight: i === weekly.length - 1 }))}
                label="Volumen pro Woche"
                formatValue={fmtVolume}
                formatTick={tick}
                tooltipTitle={(p) => `Woche ab ${format(parseISO(p.key), 'd. MMMM', { locale: de })}`}
                height={230}
              />
            ) : points.length === 1 ? (
              <p className="rounded-[16px] bg-surface-2 px-4 py-6 text-center text-[14px] text-fg-2">
                Ab zwei Trainings siehst du hier eine Kurve.
              </p>
            ) : (
              <TrendChart
                data={points}
                label={`${METRIC_LABEL[metric]} über die Zeit`}
                formatValue={fmt}
                formatTick={tick}
                selectedId={selectedSession?.workoutId}
                onSelect={(p) => setSelected(p.id)}
              />
            )}
          </div>
        )}
        {points.some((p) => p.pr) && !(metric === 'volume' && volumeMode === 'week') && points.length > 1 && (
          <p className="mt-2 flex items-center gap-2 px-1 text-[12px] text-fg-3">
            <span className="inline-block size-3 rounded-full border-[2.5px] border-accent-fg bg-surface" />
            Rekord · Punkt antippen für Details
          </p>
        )}

        {/* Details zum ausgewählten Training */}
        <AnimatePresence mode="wait">
          {selectedSession && !(metric === 'volume' && volumeMode === 'week') && (
            <motion.div
              key={selectedSession.workoutId}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2 }}
            >
              <Link
                to={`/verlauf/${selectedSession.workoutId}`}
                className="mt-4 flex items-center gap-3 rounded-[18px] bg-surface-2 p-4 active:bg-surface-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold">
                    {format(parseISO(selectedSession.date), 'EEEE, d. MMMM yyyy', { locale: de })}
                  </p>
                  <p className="font-display mt-1 text-[15px] leading-relaxed text-fg-2">
                    {selectedSession.sets.map((s, i) => (
                      <span key={s.id}>
                        {i > 0 && ' · '}
                        {exercise.is_bodyweight && s.weight_kg === 0 ? 'KG' : fmtNum(s.weight_kg)} × {s.reps}
                      </span>
                    ))}
                  </p>
                  <p className="mt-1 text-[13px] text-fg-3">
                    1RM {fmtE1RM(selectedSession.bestE1RM)} · Volumen {fmtVolume(selectedSession.volume)}
                  </p>
                </div>
                <span className="flex items-center gap-0.5 text-[14px] font-semibold text-accent-fg">
                  Training <ChevronRight size={17} />
                </span>
              </Link>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* Tabelle aller Einheiten */}
      <h2 className="mb-3 mt-8 px-1 text-[20px] font-bold tracking-tight">Alle Einheiten</h2>
      <div className="card overflow-hidden">
        <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 border-b border-line px-4 py-2.5 text-[12px] font-semibold uppercase tracking-[0.05em] text-fg-3">
          <span>Datum · bester Satz</span>
          <span className="w-16 text-right">1RM</span>
          <span className="w-16 text-right">Volumen</span>
        </div>
        {[...sessions].reverse().map((s, i) => {
          const pr = s.pr.weight || s.pr.e1rm || s.pr.reps
          return (
            <Link
              key={s.workoutId}
              to={`/verlauf/${s.workoutId}`}
              className={cn('grid grid-cols-[1fr_auto_auto] items-center gap-x-4 px-4 py-3 active:bg-surface-2', i > 0 && 'border-t border-line')}
            >
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-[15px] font-semibold">
                  {fmtDate(s.date)}
                  {pr && <Trophy size={13} className="text-gold" aria-label="Rekord" />}
                </span>
                <span className="font-display block truncate text-[13px] text-fg-2">
                  {weightLabel(s.topSet.weight_kg, exercise.is_bodyweight)} × {s.topSet.reps} · {plural(s.sets.length, 'Satz', 'Sätze')}
                </span>
              </span>
              <span className="font-display w-16 text-right text-[14px] font-semibold tnum">
                {s.bestE1RM ? fmtNum(Math.round(s.bestE1RM * 2) / 2) : '–'}
              </span>
              <span className="font-display w-16 text-right text-[14px] text-fg-2 tnum">{fmtVolume(s.volume)}</span>
            </Link>
          )
        })}
        {sessions.length === 0 && <p className="p-5 text-center text-[15px] text-fg-2">Kein Training in diesem Zeitraum.</p>}
      </div>
    </Page>
  )
}

function RecordTile({ label, value, sub, to, plain }: { label: string; value: string; sub: string; to?: string; plain?: boolean }) {
  const content = (
    <>
      <p className="flex items-center gap-1 truncate text-[12px] font-semibold text-fg-3">
        {!plain && <Trophy size={12} className="shrink-0 text-gold" />}
        {label}
      </p>
      <p className="font-display mt-1 truncate text-[24px] font-bold tracking-tight">{value}</p>
      <p className="truncate text-[12.5px] text-fg-2">{sub}</p>
    </>
  )
  return to ? (
    <Link to={to} className="card block p-4 active:opacity-80">
      {content}
    </Link>
  ) : (
    <div className="card p-4">{content}</div>
  )
}
