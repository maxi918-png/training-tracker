import { AnimatePresence, motion } from 'motion/react'
import { CalendarPlus, ChevronLeft, ChevronRight, Dumbbell, Footprints } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  getISOWeek,
  isSameMonth,
  parseISO,
  startOfMonth,
} from 'date-fns'
import { de } from 'date-fns/locale'
import { Page } from '../../components/layout/Page'
import { ActivityCard } from '../../components/ActivityCard'
import { Button, IconButton } from '../../components/ui/Button'
import { CardSkeleton, EmptyState } from '../../components/ui/Feedback'
import { Segmented } from '../../components/ui/Segmented'
import { Sheet } from '../../components/ui/Sheet'
import { startWorkout } from '../../data/actions'
import { openRunSheet } from '../../data/runSheet'
import { useIndex, useReady } from '../../data/useIndex'
import { weekKey, weekStart, type Activity } from '../../lib/analytics'
import { fmtLongDate, fmtVolume, plural, todayISO } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { fmtKmTotal } from '../../lib/running'
import { cn } from '../../lib/cn'

type View = 'list' | 'calendar'

function loadView(): View {
  try {
    return localStorage.getItem('satzbuch-history-view') === 'calendar' ? 'calendar' : 'list'
  } catch {
    return 'list'
  }
}

export default function HistoryPage() {
  const ready = useReady()
  const index = useIndex()
  const navigate = useNavigate()
  const [view, setView] = useState<View>(loadView)
  const [backfill, setBackfill] = useState<string | null>(null)

  const changeView = (v: View) => {
    setView(v)
    try {
      localStorage.setItem('satzbuch-history-view', v)
    } catch {
      /* egal */
    }
  }

  const createFor = (date: string) => {
    const row = startWorkout({ date, live: false })
    setBackfill(null)
    navigate(`/verlauf/${row.id}`, { state: { autoPick: true } })
  }

  return (
    <Page
      title="Verlauf"
      actions={
        <IconButton label="Training nachtragen" onClick={() => setBackfill(todayISO())}>
          <CalendarPlus size={22} />
        </IconButton>
      }
    >
      <Segmented
        ariaLabel="Ansicht"
        options={[
          { value: 'list', label: 'Liste' },
          { value: 'calendar', label: 'Kalender' },
        ]}
        value={view}
        onChange={changeView}
        className="mb-5 mt-2"
      />

      {!ready ? (
        <div className="flex flex-col gap-2.5">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : index.activities.length === 0 && view === 'list' ? (
        <EmptyState
          icon={<Dumbbell size={30} />}
          title="Noch kein Training"
          text="Starte dein erstes Training oder trag einen Lauf ein – danach findest du hier alles mit allen Details."
          action={
            <Button size="lg" full onClick={() => navigate('/training')}>
              Zum Training
            </Button>
          }
        />
      ) : view === 'list' ? (
        <WeekList activities={index.activities} />
      ) : (
        <CalendarView activities={index.activities} onBackfill={(d) => setBackfill(d)} />
      )}

      <Sheet
        open={backfill !== null}
        onClose={() => setBackfill(null)}
        title="Training nachtragen"
        description="Für welchen Tag – und was hast du gemacht?"
        footer={
          <div className="grid grid-cols-2 gap-2.5">
            <Button
              size="lg"
              variant="secondary"
              icon={<Footprints size={19} />}
              onClick={() => {
                const d = backfill ?? todayISO()
                setBackfill(null)
                openRunSheet({ date: d })
              }}
            >
              Lauf
            </Button>
            <Button size="lg" icon={<Dumbbell size={19} />} onClick={() => backfill && createFor(backfill)}>
              Kraft
            </Button>
          </div>
        }
      >
        <input
          type="date"
          value={backfill ?? todayISO()}
          max={todayISO()}
          onChange={(e) => setBackfill(e.target.value || todayISO())}
          className="mt-3 h-14 w-full rounded-[16px] bg-surface-2 px-4 text-[17px] font-semibold outline-none"
          aria-label="Datum"
        />
      </Sheet>
    </Page>
  )
}

function WeekList({ activities }: { activities: Activity[] }) {
  const groups = useMemo(() => {
    const map = new Map<string, Activity[]>()
    for (const a of activities) {
      const k = weekKey(a.date)
      const list = map.get(k)
      if (list) list.push(a)
      else map.set(k, [a])
    }
    return [...map.entries()]
  }, [activities])

  const [limit, setLimit] = useState(12)

  return (
    <div className="flex flex-col gap-7">
      {groups.slice(0, limit).map(([k, list]) => {
        const start = parseISO(k)
        const end = endOfWeek(start, { weekStartsOn: 1 })
        const volume = list.reduce((s, a) => s + (a.type === 'workout' ? a.workout.volume : 0), 0)
        const meters = list.reduce((s, a) => s + (a.type === 'run' ? a.run.run.distance_m : 0), 0)
        const thisWeek = k === format(weekStart(new Date()), 'yyyy-MM-dd')
        return (
          <section key={k}>
            <div className="mb-2.5 flex items-end justify-between gap-3 px-1">
              <div className="min-w-0">
                <h2 className="text-[16px] font-bold">{thisWeek ? 'Diese Woche' : `KW ${getISOWeek(start)}`}</h2>
                <p className="text-[13px] font-medium text-fg-3">
                  {format(start, 'd. MMM', { locale: de })} – {format(end, 'd. MMM', { locale: de })}
                </p>
              </div>
              <span className="shrink-0 text-[13px] font-medium text-fg-3">
                {plural(list.length, 'Training', 'Trainings')}
                {volume > 0 && ` · ${fmtVolume(volume)}`}
                {meters > 0 && ` · ${fmtKmTotal(meters)}`}
              </span>
            </div>
            <div className="flex flex-col gap-2.5">
              {list.map((a) => (
                <ActivityCard key={a.id} activity={a} />
              ))}
            </div>
          </section>
        )
      })}
      {groups.length > limit && (
        <Button variant="secondary" full onClick={() => setLimit((l) => l + 12)}>
          Ältere Trainings laden
        </Button>
      )}
    </div>
  )
}

function CalendarView({ activities, onBackfill }: { activities: Activity[]; onBackfill: (date: string) => void }) {
  const [month, setMonth] = useState(() => startOfMonth(new Date()))
  const [selected, setSelected] = useState<string>(todayISO())
  const [direction, setDirection] = useState(0)

  const byDate = useMemo(() => {
    const map = new Map<string, Activity[]>()
    for (const a of activities) {
      const list = map.get(a.date)
      if (list) list.push(a)
      else map.set(a.date, [a])
    }
    return map
  }, [activities])

  const days = eachDayOfInterval({
    start: weekStart(startOfMonth(month)),
    end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }),
  })

  const inMonth = activities.filter((a) => isSameMonth(parseISO(a.date), month)).length
  const selectedList = byDate.get(selected) ?? []
  const today = todayISO()

  const go = (delta: number) => {
    haptic()
    setDirection(delta)
    setMonth((m) => addMonths(m, delta))
  }

  return (
    <>
      <div className="card p-4">
        <div className="mb-3 flex items-center">
          <IconButton label="Vorheriger Monat" onClick={() => go(-1)}>
            <ChevronLeft size={22} />
          </IconButton>
          <div className="flex-1 text-center">
            <p className="text-[17px] font-bold capitalize">{format(month, 'MMMM yyyy', { locale: de })}</p>
            <p className="text-[13px] text-fg-3">{plural(inMonth, 'Training', 'Trainings')}</p>
          </div>
          <IconButton label="Nächster Monat" onClick={() => go(1)} disabled={isSameMonth(month, new Date())}>
            <ChevronRight size={22} />
          </IconButton>
        </div>
        <div className="grid grid-cols-7 text-center text-[12px] font-semibold text-fg-3">
          {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => (
            <span key={d} className="pb-2">
              {d}
            </span>
          ))}
        </div>
        <AnimatePresence mode="popLayout" initial={false} custom={direction}>
          <motion.div
            key={month.toISOString()}
            custom={direction}
            initial={{ opacity: 0, x: direction * 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: direction * -40 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="grid grid-cols-7 gap-y-1"
          >
            {days.map((d) => {
              const iso = format(d, 'yyyy-MM-dd')
              const trained = byDate.has(iso)
              const isSel = iso === selected
              const outside = !isSameMonth(d, month)
              return (
                <button
                  key={iso}
                  onClick={() => {
                    haptic()
                    setSelected(iso)
                  }}
                  aria-label={`${fmtLongDate(iso)}${trained ? ', Training' : ''}`}
                  aria-pressed={isSel}
                  className="flex h-11 items-center justify-center"
                >
                  <span
                    className={cn(
                      'font-display flex size-10 items-center justify-center rounded-full text-[16px] font-semibold transition-colors',
                      trained && 'bg-accent text-accent-ink',
                      !trained && isSel && 'bg-surface-3',
                      !trained && !isSel && (outside ? 'text-fg-3/50' : 'text-fg'),
                      isSel && trained && 'ring-2 ring-fg ring-offset-2 ring-offset-[var(--surface)]',
                      iso === today && !trained && !isSel && 'ring-1 ring-inset ring-accent-fg',
                      outside && trained && 'opacity-50',
                    )}
                  >
                    {d.getDate()}
                  </span>
                </button>
              )
            })}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="mt-5">
        <p className="mb-2.5 px-1 text-[15px] font-bold">{fmtLongDate(selected)}</p>
        {selectedList.length ? (
          <div className="flex flex-col gap-2.5">
            {selectedList.map((a) => (
              <ActivityCard key={a.id} activity={a} />
            ))}
          </div>
        ) : (
          <div className="card flex items-center gap-3 p-4">
            <p className="flex-1 text-[15px] text-fg-2">Kein Training an diesem Tag.</p>
            {selected <= today && (
              <Button size="sm" variant="secondary" onClick={() => onBackfill(selected)}>
                Nachtragen
              </Button>
            )}
          </div>
        )}
      </div>
    </>
  )
}
