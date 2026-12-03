import { motion } from 'motion/react'
import { ChevronRight, CloudOff, Dumbbell, Flame, Footprints, Play, Trophy } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router'
import { format } from 'date-fns'
import { Page } from '../../components/layout/Page'
import { ActivityCard } from '../../components/ActivityCard'
import { CardSkeleton, EmptyState, ProgressRing, SectionTitle, Skeleton } from '../../components/ui/Feedback'
import { startWorkout } from '../../data/actions'
import { openRunSheet } from '../../data/runSheet'
import { useData } from '../../data/store'
import { useIndex, useProfile, useReady } from '../../data/useIndex'
import { e1rm, PR_LABEL, streakWeeks, thisWeek, weekStart } from '../../lib/analytics'
import { fmtE1RM, fmtLongDate, fmtNum, fmtRelativeDay, fmtVolume, greeting, todayISO } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { classById, fmtKmTotal, fmtPace } from '../../lib/running'
import { useAuth } from '../../lib/auth'
import { cn } from '../../lib/cn'

const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']

export default function DashboardPage() {
  const ready = useReady()
  const loadError = useData((s) => s.loadError)
  const index = useIndex()
  const profile = useProfile()
  const metaName = useAuth((s) => s.session?.user.user_metadata?.display_name as string | undefined)
  const navigate = useNavigate()

  const name = profile?.display_name ?? metaName ?? ''
  const goal = profile?.weekly_goal ?? 3

  // Wochenziel und Serie zählen jedes Training – Krafttraining und Lauf
  const stats = useMemo(() => {
    const now = new Date()
    const week = thisWeek(index.activities, now)
    const ws = weekStart(now)
    const days = DAYS.map((label, i) => {
      const d = new Date(ws)
      d.setDate(ws.getDate() + i)
      const iso = format(d, 'yyyy-MM-dd')
      return { label, iso, trained: week.some((a) => a.date === iso), today: iso === todayISO() }
    })
    let volume = 0
    let meters = 0
    for (const a of week) {
      if (a.type === 'workout') volume += a.workout.volume
      else meters += a.run.run.distance_m
    }
    return { count: week.length, volume, meters, streak: streakWeeks(index.activities, now), days }
  }, [index.activities])

  // Neueste Rekorde aus Kraft (Gewicht, 1RM, Wdh.) und Laufen (Bestwert je Distanzklasse)
  const records = useMemo(() => {
    const strength = index.prEvents.map((p) => ({ type: 'strength' as const, date: p.date, key: `${p.workoutId}-${p.exerciseId}`, p }))
    const runs = index.running.recordEvents.map((e) => ({ type: 'run' as const, date: e.date, key: `run-${e.runId}`, e }))
    return [...strength, ...runs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8)
  }, [index.prEvents, index.running.recordEvents])

  const start = () => {
    haptic()
    if (!index.activeWorkout) startWorkout()
    navigate('/training', { state: { autoPick: !index.activeWorkout } })
  }

  return (
    <Page title={name ? `${greeting()}, ${name.split(' ')[0]}` : greeting()} eyebrow={fmtLongDate(todayISO())}>
      {!ready && loadError ? (
        <EmptyState
          icon={<CloudOff size={30} />}
          title="Keine Verbindung"
          text="Deine Daten konnten nicht geladen werden. Sobald du wieder online bist, geht es automatisch weiter."
        />
      ) : !ready ? (
        <DashboardSkeleton />
      ) : (
        <>
          {/* Hauptaktion */}
          <motion.button
            whileTap={{ scale: 0.98 }}
            onClick={start}
            className="relative mt-2 flex w-full items-center gap-4 overflow-hidden rounded-[26px] bg-accent p-5 text-left text-accent-ink shadow-[0_18px_44px_-18px_rgb(170_220_30/0.75)]"
          >
            <div aria-hidden className="absolute -right-8 -top-10 size-40 rounded-full bg-white/25 blur-2xl" />
            <span className="relative flex size-14 items-center justify-center rounded-full bg-accent-ink text-accent">
              <Play size={24} fill="currentColor" className="ml-0.5" />
            </span>
            <span className="relative flex-1">
              <span className="block text-[20px] font-bold tracking-tight">
                {index.activeWorkout ? 'Training fortsetzen' : 'Training starten'}
              </span>
              <span className="block text-[14px] font-medium opacity-70">
                {index.activeWorkout ? 'Dein Training läuft noch' : 'Ein Tap – und los geht’s'}
              </span>
            </span>
            <ChevronRight size={22} className="relative opacity-60" />
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.98 }}
            onClick={() => {
              haptic()
              openRunSheet()
            }}
            className="card mt-2.5 flex w-full items-center gap-3.5 px-4 py-3 text-left"
          >
            <span className="flex size-10 items-center justify-center rounded-full bg-accent-soft text-accent-fg">
              <Footprints size={20} strokeWidth={2.3} />
            </span>
            <span className="flex-1">
              <span className="block text-[16px] font-semibold">Lauf eintragen</span>
              <span className="block text-[13px] text-fg-3">Strecke, Zeit, Höhenmeter</span>
            </span>
            <ChevronRight size={18} className="text-fg-3" />
          </motion.button>

          {/* Woche & Serie */}
          <div className="mt-4 grid grid-cols-[1.35fr_1fr] gap-3">
            <div className="card p-4">
              <div className="flex items-center gap-3.5">
                <ProgressRing value={stats.count} max={goal} size={64} stroke={7}>
                  <span className="font-display text-[19px] font-bold">
                    {stats.count}
                    <span className="text-[13px] text-fg-3">/{goal}</span>
                  </span>
                </ProgressRing>
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-fg-2">Diese Woche</p>
                  <p className="text-[15px] font-semibold leading-snug">
                    {stats.count >= goal ? 'Ziel erreicht! 🎉' : `Noch ${goal - stats.count} bis zum Ziel`}
                  </p>
                </div>
              </div>
              <div className="mt-3.5 flex justify-between">
                {stats.days.map((d) => (
                  <div key={d.iso} className="flex flex-col items-center gap-1">
                    <span
                      className={cn(
                        'size-[22px] rounded-full transition-colors',
                        d.trained ? 'bg-accent' : 'bg-surface-3',
                        d.today && !d.trained && 'ring-2 ring-inset ring-accent-fg/50',
                      )}
                    />
                    <span className={cn('text-[10.5px] font-semibold', d.today ? 'text-fg' : 'text-fg-3')}>{d.label}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="card flex flex-col justify-between p-4">
              <span
                className={cn(
                  'flex size-10 items-center justify-center rounded-[13px]',
                  stats.streak ? 'bg-[#ff8a3d]/15 text-[#ff8a3d]' : 'bg-surface-2 text-fg-3',
                )}
              >
                <Flame size={21} strokeWidth={2.4} />
              </span>
              <div>
                <p className="font-display mt-3 text-[30px] font-bold leading-none tracking-tight">
                  {stats.streak}
                  <span className="ml-1 text-[15px] font-semibold text-fg-2">{stats.streak === 1 ? 'Woche' : 'Wochen'}</span>
                </p>
                <p className="mt-1 text-[13px] font-medium text-fg-2">Trainingsserie</p>
              </div>
            </div>
          </div>
          {(stats.volume > 0 || stats.meters > 0) && (
            <p className="mt-2.5 px-1 text-[13px] text-fg-3">
              Diese Woche:{' '}
              {stats.volume > 0 && (
                <>
                  bewegt <span className="font-semibold text-fg-2">{fmtVolume(stats.volume)}</span>
                </>
              )}
              {stats.volume > 0 && stats.meters > 0 && ' · '}
              {stats.meters > 0 && (
                <>
                  gelaufen <span className="font-semibold text-fg-2">{fmtKmTotal(stats.meters)}</span>
                </>
              )}
            </p>
          )}

          {index.activities.length === 0 ? (
            <div className="card mt-6">
              <EmptyState
                icon={<Dumbbell size={30} />}
                title="Noch kein Training"
                text="Starte dein erstes Training oder trag einen Lauf ein – hier siehst du danach deine Woche, Serien und Rekorde."
              />
            </div>
          ) : (
            <>
              {records.length > 0 && (
                <>
                  <SectionTitle>Neueste Rekorde</SectionTitle>
                  <div className="no-scrollbar -mx-5 flex snap-x gap-3 overflow-x-auto px-5 pb-1">
                    {records.map((rec) => {
                      if (rec.type === 'run') {
                        const cls = classById(rec.e.classId)
                        return (
                          <Link
                            key={rec.key}
                            to="/fortschritt"
                            state={{ view: 'run', cls: rec.e.classId }}
                            className="card w-[168px] shrink-0 snap-start p-4"
                          >
                            <span className="flex size-9 items-center justify-center rounded-full bg-gold-soft text-gold">
                              <Footprints size={17} strokeWidth={2.5} />
                            </span>
                            <p className="mt-3 truncate text-[15px] font-semibold">{cls?.name}</p>
                            <p className="font-display mt-0.5 text-[20px] font-bold tracking-tight">{fmtPace(rec.e.pace)} /km</p>
                            <p className="mt-0.5 truncate text-[12.5px] text-fg-3">Bestwert · {fmtRelativeDay(rec.e.date)}</p>
                          </Link>
                        )
                      }
                      const p = rec.p
                      const ex = index.histories.get(p.exerciseId)?.exercise
                      return (
                        <Link
                          key={rec.key}
                          to={`/fortschritt/${p.exerciseId}`}
                          className="card w-[168px] shrink-0 snap-start p-4"
                        >
                          <span className="flex size-9 items-center justify-center rounded-full bg-gold-soft text-gold">
                            <Trophy size={17} strokeWidth={2.5} />
                          </span>
                          <p className="mt-3 truncate text-[15px] font-semibold">{ex?.name}</p>
                          <p className="font-display mt-0.5 text-[20px] font-bold tracking-tight">
                            {p.kind === 'reps'
                              ? `${p.reps} Wdh.`
                              : p.kind === 'e1rm'
                                ? fmtE1RM(e1rm(p.weight, p.reps))
                                : `${fmtNum(p.weight)} kg`}
                          </p>
                          <p className="mt-0.5 truncate text-[12.5px] text-fg-3">
                            {PR_LABEL[p.kind]} · {fmtRelativeDay(p.date)}
                          </p>
                        </Link>
                      )
                    })}
                  </div>
                </>
              )}

              <SectionTitle
                action={
                  <Link to="/verlauf" className="-my-2 flex h-11 items-center px-1 text-[15px] font-semibold text-accent-fg">
                    Alle
                  </Link>
                }
              >
                Letzte Trainings
              </SectionTitle>
              <div className="flex flex-col gap-2.5">
                {index.activities.slice(0, 4).map((a) => (
                  <ActivityCard key={a.id} activity={a} />
                ))}
              </div>
            </>
          )}
        </>
      )}
    </Page>
  )
}

function DashboardSkeleton() {
  return (
    <div className="mt-2" aria-busy="true" aria-label="Wird geladen">
      <Skeleton className="h-[96px] rounded-[26px]" />
      <div className="mt-4 grid grid-cols-[1.35fr_1fr] gap-3">
        <Skeleton className="h-[150px] rounded-[22px]" />
        <Skeleton className="h-[150px] rounded-[22px]" />
      </div>
      <Skeleton className="mt-8 h-6 w-40" />
      <CardSkeleton className="mt-3" />
      <CardSkeleton className="mt-2.5" />
    </div>
  )
}
