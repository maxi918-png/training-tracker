import { motion } from 'motion/react'
import { ChartLine, ChevronRight, Dumbbell, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { differenceInCalendarWeeks, format, parseISO } from 'date-fns'
import { de } from 'date-fns/locale'
import { Page } from '../../components/layout/Page'
import { CardSkeleton, EmptyState } from '../../components/ui/Feedback'
import { ChipRow, Segmented } from '../../components/ui/Segmented'
import { useIndex, useProfile, useReady } from '../../data/useIndex'
import { extraLoad, setVolume, weekStart, weeklyCounts } from '../../lib/analytics'
import { fmtE1RM, fmtInt, fmtNum, fmtRelativeDay, fmtVolume, plural } from '../../lib/format'
import { MUSCLE_GROUPS } from '../../lib/types'
import { matchesQuery } from '../workout/helpers'
import { BarsChart, HBarList, RANGE_OPTIONS, rangeStart, Sparkline, type Range } from './charts'
import { RunProgress } from './RunProgress'

type View = 'strength' | 'run'

function loadView(): View | null {
  try {
    const v = localStorage.getItem('satzbuch-progress-view')
    return v === 'run' || v === 'strength' ? v : null
  } catch {
    return null
  }
}

export function useRange(key: string): [Range, (r: Range) => void] {
  const [range, setRange] = useState<Range>(() => {
    try {
      return (localStorage.getItem(key) as Range | null) ?? '3m'
    } catch {
      return '3m'
    }
  })
  return [
    range,
    (r) => {
      setRange(r)
      try {
        localStorage.setItem(key, r)
      } catch {
        /* egal */
      }
    },
  ]
}

export default function ProgressPage() {
  const ready = useReady()
  const index = useIndex()
  const profile = useProfile()
  const [range, setRange] = useRange('satzbuch-range')
  const [groupMetric, setGroupMetric] = useState<'volume' | 'sets'>('volume')
  const [query, setQuery] = useState('')
  // Von außen (z. B. Rekordkarte auf der Startseite) direkt zu einer Distanzklasse springen
  const nav = useLocation().state as { view?: View; cls?: string } | null
  const [view, setViewState] = useState<View>(
    () => nav?.view ?? loadView() ?? (index.workouts.length === 0 && index.running.runs.length > 0 ? 'run' : 'strength'),
  )
  const setView = (v: View) => {
    setViewState(v)
    try {
      localStorage.setItem('satzbuch-progress-view', v)
    } catch {
      /* egal */
    }
  }

  const since = rangeStart(range)
  const inRange = useMemo(
    () => index.workouts.filter((w) => !since || parseISO(w.workout.date) >= since),
    [index.workouts, since],
  )

  // Trainings pro Woche zählt alles – Krafttraining und Läufe (wie Wochenziel und Serie)
  const activitiesInRange = useMemo(
    () => index.activities.filter((a) => !since || parseISO(a.date) >= since),
    [index.activities, since],
  )
  const runsInRange = activitiesInRange.filter((a) => a.type === 'run').length

  const weekCount = useMemo(() => {
    const now = new Date()
    let n: number
    if (range === 'all') {
      const first = index.activities[index.activities.length - 1]
      n = first ? differenceInCalendarWeeks(now, parseISO(first.date), { weekStartsOn: 1 }) + 1 : 8
    } else {
      n = differenceInCalendarWeeks(now, since!, { weekStartsOn: 1 }) + 1
    }
    return Math.min(Math.max(n, 4), 104)
  }, [index.activities, range, since])

  const weeks = useMemo(() => {
    const now = new Date()
    const current = format(weekStart(now), 'yyyy-MM-dd')
    return weeklyCounts(index.activities, weekCount, now).map((w) => ({
      key: w.weekStart,
      label: format(parseISO(w.weekStart), 'd.M.'),
      value: w.count,
      highlight: w.weekStart === current,
    }))
  }, [index.activities, weekCount])

  const groups = useMemo(() => {
    const vol = new Map<string, number>()
    const sets = new Map<string, number>()
    for (const w of inRange) {
      for (const b of w.blocks) {
        const exercise = index.histories.get(b.exerciseId)?.exercise
        const g = exercise?.muscle_group
        if (!g) continue
        const extra = extraLoad(exercise, index.bodyWeight)
        vol.set(g, (vol.get(g) ?? 0) + b.sets.reduce((s, x) => s + setVolume(x, extra), 0))
        sets.set(g, (sets.get(g) ?? 0) + b.sets.length)
      }
    }
    return MUSCLE_GROUPS.map((g) => ({
      label: g,
      value: groupMetric === 'volume' ? (vol.get(g) ?? 0) : (sets.get(g) ?? 0),
    }))
      .filter((g) => g.value > 0)
      .sort((a, b) => b.value - a.value)
      .map((g) => ({ ...g, display: groupMetric === 'volume' ? fmtVolume(g.value) : plural(g.value, 'Satz', 'Sätze') }))
  }, [inRange, index.histories, index.bodyWeight, groupMetric])

  const exercises = useMemo(
    () =>
      index.recentExerciseIds
        .map((id) => index.histories.get(id)!)
        .filter((h) => matchesQuery(h.exercise, query))
        .map((h) => {
          const sessions = h.sessions.filter((s) => !since || parseISO(s.date) >= since)
          const bw = h.exercise.is_bodyweight && (h.best.weight?.value ?? 0) === 0
          return {
            h,
            spark: sessions.map((s) => (bw ? s.maxReps : s.bestE1RM)).slice(-16),
            best: bw ? `${h.best.reps?.value ?? 0} Wdh.` : h.best.e1rm ? fmtE1RM(h.best.e1rm.value) : '–',
            bestLabel: bw ? 'max. Wdh.' : '1RM',
          }
        }),
    [index, query, since],
  )

  const avg = activitiesInRange.length && weeks.length ? activitiesInRange.length / weeks.length : 0

  return (
    <Page title="Fortschritt">
      {!ready ? (
        <div className="flex flex-col gap-3">
          <CardSkeleton lines={4} />
          <CardSkeleton lines={3} />
        </div>
      ) : index.activities.length === 0 ? (
        <EmptyState
          icon={<ChartLine size={30} />}
          title="Noch keine Daten"
          text="Nach deinen ersten Trainings und Läufen siehst du hier, wie du stärker und schneller wirst."
        />
      ) : (
        <>
          <ChipRow options={RANGE_OPTIONS} value={range} onChange={setRange} className="mt-1" />

          <motion.section layout className="card mt-4 p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-bold tracking-tight">Trainings pro Woche</h2>
                <p className="text-[14px] text-fg-2">
                  {plural(activitiesInRange.length, 'Training', 'Trainings')}
                  {runsInRange > 0 && ` (davon ${plural(runsInRange, 'Lauf', 'Läufe')})`} · Ø {fmtNum(Math.round(avg * 10) / 10)} pro
                  Woche
                </p>
                {profile?.weekly_goal && (
                  <p className="mt-1 flex items-center gap-1.5 text-[12px] text-fg-3">
                    <span className="inline-block h-px w-4 bg-fg-2" /> Wochenziel: {profile.weekly_goal}
                  </p>
                )}
              </div>
            </div>
            <div className="-mx-2 mt-3">
              <BarsChart
                data={weeks}
                label="Trainings pro Woche"
                formatValue={(n) => plural(n, 'Training', 'Trainings')}
                tooltipTitle={(p) => `Woche ab ${format(parseISO(p.key), 'd. MMMM', { locale: de })}`}
                goal={profile?.weekly_goal}
                allowDecimals={false}
              />
            </div>
          </motion.section>

          <Segmented
            ariaLabel="Bereich"
            className="mt-6"
            options={[
              { value: 'strength', label: 'Kraft' },
              { value: 'run', label: 'Laufen' },
            ]}
            value={view}
            onChange={setView}
          />

          {view === 'run' ? (
            <RunProgress since={since} weeks={weekCount} initialClass={nav?.cls} />
          ) : index.workouts.length === 0 ? (
            <EmptyState
              icon={<Dumbbell size={30} />}
              title="Noch kein Krafttraining"
              text="Sobald du Sätze einträgst, siehst du hier Volumen pro Muskelgruppe und den Verlauf jeder Übung."
            />
          ) : (
          <>
          <section className="card mt-3 p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-[17px] font-bold tracking-tight">Muskelgruppen</h2>
              <Segmented
                size="sm"
                className="w-[170px]"
                ariaLabel="Kennzahl"
                options={[
                  { value: 'volume', label: 'Volumen' },
                  { value: 'sets', label: 'Sätze' },
                ]}
                value={groupMetric}
                onChange={setGroupMetric}
              />
            </div>
            {groups.length ? (
              <HBarList items={groups} />
            ) : (
              <p className="py-4 text-center text-[15px] text-fg-2">In diesem Zeitraum noch kein Training.</p>
            )}
            {groupMetric === 'volume' && (
              <p className="mt-4 text-[12px] text-fg-3">
                {index.bodyWeight > 0
                  ? 'Volumen = Gewicht × Wiederholungen. Bei Körpergewichtsübungen zählt dein Körpergewicht mit.'
                  : 'Volumen = Gewicht × Wiederholungen. Körpergewichtsübungen zählen nur mit Zusatzgewicht – oder trag im Profil dein Körpergewicht ein.'}
              </p>
            )}
          </section>

          <div className="mb-3 mt-8 flex items-end justify-between px-1">
            <h2 className="text-[20px] font-bold tracking-tight">Übungen</h2>
            <span className="text-[13px] text-fg-3">{fmtInt(index.histories.size)} trainiert</span>
          </div>
          {index.histories.size > 6 && (
            <div className="mb-3 flex h-11 items-center gap-2.5 rounded-[14px] bg-surface-2 px-3.5">
              <Search size={18} className="text-fg-3" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Übung suchen"
                aria-label="Übung suchen"
                className="h-full min-w-0 flex-1 bg-transparent text-[16px] outline-none"
              />
              {query && (
                <button onClick={() => setQuery('')} aria-label="Suche leeren" className="-mr-1.5 flex size-9 items-center justify-center text-fg-3">
                  <X size={18} />
                </button>
              )}
            </div>
          )}
          <div className="card overflow-hidden">
            {exercises.map(({ h, spark, best, bestLabel }, i) => (
              <Link
                key={h.exercise.id}
                to={`/fortschritt/${h.exercise.id}`}
                className={`flex min-h-[68px] items-center gap-3 px-4 py-3 active:bg-surface-2 ${i ? 'border-t border-line' : ''}`}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[16px] font-semibold">{h.exercise.name}</p>
                  <p className="truncate text-[13px] text-fg-3">
                    {h.exercise.muscle_group} · {fmtRelativeDay(h.lastDate)} · {plural(h.sessions.length, 'Einheit', 'Einheiten')}
                  </p>
                </div>
                <Sparkline values={spark} />
                <div className="w-[72px] text-right">
                  <p className="font-display text-[16px] font-semibold">{best}</p>
                  <p className="text-[11px] font-medium text-fg-3">{bestLabel}</p>
                </div>
                <ChevronRight size={18} className="shrink-0 text-fg-3" />
              </Link>
            ))}
            {exercises.length === 0 && <p className="p-5 text-center text-[15px] text-fg-2">Keine passende Übung.</p>}
          </div>
          </>
          )}
        </>
      )}
    </Page>
  )
}

