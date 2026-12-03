import { motion } from 'motion/react'
import {
  Bell,
  ChevronRight,
  Heart,
  Share2,
  Users,
  Cloud,
  CloudOff,
  Dumbbell,
  FileDown,
  LogOut,
  Minus,
  Monitor,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  Scale,
  Sun,
  Target,
  Timer,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { format, parseISO } from 'date-fns'
import { de } from 'date-fns/locale'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { ConfirmSheet, Sheet } from '../../components/ui/Sheet'
import { Switch } from '../../components/ui/Switch'
import { Segmented } from '../../components/ui/Segmented'
import { TextField } from '../../components/ui/TextField'
import { updateProfile } from '../../data/actions'
import { useSession } from '../../data/session'
import { useSettings, type ThemePref } from '../../data/settings'
import { endSession, syncNow, useData } from '../../data/store'
import { useIndex, useProfile } from '../../data/useIndex'
import { useAuth } from '../../lib/auth'
import { exportCsv } from '../../lib/csv'
import { fmtInt, fmtKg, fmtMinSec, fmtVolume, parseDecimal } from '../../lib/format'
import { fmtKmTotal } from '../../lib/running'
import { haptic } from '../../lib/haptics'
import { detachPush, disablePush, enablePush, getPushState, sendTestPush, type PushState } from '../../lib/push'
import { supabase } from '../../lib/supabase'
import { toast } from '../../lib/toast'
import { cn } from '../../lib/cn'
import { DEFAULT_REST_SECONDS } from '../../lib/types'

const REST_STEP = 15
const REST_MIN = 30
const REST_MAX = 600

/** Pausenzeit in 15-s-Schritten zwischen 0:30 und 10:00; unter 0:30 = „Aus“ */
function stepRest(current: number, direction: 1 | -1): number {
  if (direction > 0) return current < REST_MIN ? REST_MIN : Math.min(REST_MAX, current + REST_STEP)
  return current <= REST_MIN ? 0 : Math.max(REST_MIN, current - REST_STEP)
}

export default function ProfilePage() {
  const profile = useProfile()
  const session = useAuth((s) => s.session)
  const index = useIndex()
  const { theme, setTheme } = useSettings()
  const outbox = useData((s) => s.outbox.length)
  const status = useData((s) => s.status)
  const [editName, setEditName] = useState(false)
  const [name, setName] = useState('')
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [editWeight, setEditWeight] = useState(false)
  const [weightInput, setWeightInput] = useState('')

  const displayName = profile?.display_name ?? (session?.user.user_metadata?.display_name as string | undefined) ?? 'Du'
  const initials = displayName
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
  const goal = profile?.weekly_goal ?? 3
  const rest = profile?.rest_seconds ?? DEFAULT_REST_SECONDS
  const bodyWeight = profile?.body_weight_kg ?? null
  const totalSets = index.workouts.reduce((s, w) => s + w.setCount, 0)
  const totalVolume = index.workouts.reduce((s, w) => s + w.volume, 0)
  const runMeters = index.running.runs.reduce((s, r) => s + r.run.distance_m, 0)
  const hasRuns = index.running.runs.length > 0

  const saveName = () => {
    const clean = name.trim().replace(/\s+/g, ' ')
    if (!clean) return toast.error('Bitte gib einen Namen ein.')
    if (clean.length > 40) return toast.error('Höchstens 40 Zeichen.')
    updateProfile({ display_name: clean })
    setEditName(false)
    toast.success('Name gespeichert')
  }

  const saveWeight = () => {
    const n = parseDecimal(weightInput)
    if (!Number.isFinite(n) || n < 20 || n > 400) return toast.error('Bitte gib ein Gewicht zwischen 20 und 400 kg ein.')
    updateProfile({ body_weight_kg: Math.round(n * 10) / 10 })
    setEditWeight(false)
    toast.success('Körpergewicht gespeichert', 'Wird ab jetzt bei Körpergewichtsübungen mitgezählt.')
  }

  const doExport = async () => {
    setExporting(true)
    try {
      if (totalSets === 0 && !hasRuns) {
        toast.info('Noch nichts zu exportieren', 'Trag zuerst ein paar Sätze oder einen Lauf ein.')
        return
      }
      const result = await exportCsv(useData.getState().local)
      if (result === 'downloaded')
        toast.success('Export erstellt', totalSets && hasRuns ? 'Zwei CSV-Dateien (Sätze und Läufe) liegen in deinen Downloads.' : 'Die CSV-Datei liegt in deinen Downloads.')
    } finally {
      setExporting(false)
    }
  }

  const logout = async () => {
    // Gerät vom Konto lösen, damit keine Mitteilungen mehr ankommen (offline: nicht warten)
    const uid = session?.user.id
    if (uid) await Promise.race([detachPush(uid), new Promise((r) => setTimeout(r, 2500))])
    useSession.setState({ pendingExercises: {}, focused: {}, rest: null })
    endSession(true)
    await supabase.auth.signOut({ scope: 'local' })
  }

  return (
    <Page title="Profil">
      {/* Kopf */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="card mt-2 flex items-center gap-4 p-5"
      >
        <div className="flex size-16 shrink-0 items-center justify-center rounded-full bg-[radial-gradient(circle_at_30%_25%,#e4ff8a,#c6f432_45%,#8fbf00)] text-[22px] font-bold text-accent-ink shadow-[0_10px_24px_-10px_rgb(170_220_30/0.8)]">
          {initials}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[21px] font-bold tracking-tight">{displayName}</p>
          <p className="truncate text-[14px] text-fg-2">{session?.user.email}</p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={<Pencil size={16} />}
          onClick={() => {
            setName(displayName)
            setEditName(true)
          }}
          aria-label="Namen bearbeiten"
        />
      </motion.div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <MiniStat label="Trainings" value={fmtInt(index.activities.length)} />
        {hasRuns ? (
          <>
            <MiniStat label="Bewegt" value={fmtVolume(totalVolume)} />
            <MiniStat label="Gelaufen" value={fmtKmTotal(runMeters)} />
          </>
        ) : (
          <>
            <MiniStat label="Sätze" value={fmtInt(totalSets)} />
            <MiniStat label="Bewegt" value={fmtVolume(totalVolume)} />
          </>
        )}
      </div>
      {profile?.created_at && (
        <p className="mt-2 px-1 text-[13px] text-fg-3">
          Dabei seit {format(parseISO(profile.created_at), 'MMMM yyyy', { locale: de })}
        </p>
      )}

      <Group title="Training">
        <Row icon={<Target size={19} />} label="Wochenziel" hint="Trainings pro Woche">
          <div className="flex items-center gap-1">
            <RoundStep label="Wochenziel verringern" disabled={goal <= 1} onClick={() => updateProfile({ weekly_goal: goal - 1 })}>
              <Minus size={17} strokeWidth={2.6} />
            </RoundStep>
            <span className="font-display w-7 text-center text-[19px] font-bold">{goal}</span>
            <RoundStep label="Wochenziel erhöhen" disabled={goal >= 7} onClick={() => updateProfile({ weekly_goal: goal + 1 })}>
              <Plus size={17} strokeWidth={2.6} />
            </RoundStep>
          </div>
        </Row>
        <div className="border-t border-line">
          <Row icon={<Timer size={19} />} label="Pausen-Timer" hint="Nach jedem Satz">
            <div className="flex items-center gap-1">
              <RoundStep label="Pause verkürzen" disabled={rest <= 0} onClick={() => updateProfile({ rest_seconds: stepRest(rest, -1) })}>
                <Minus size={17} strokeWidth={2.6} />
              </RoundStep>
              <span className="font-display w-[52px] text-center text-[18px] font-bold tnum" aria-live="polite">
                {rest > 0 ? fmtMinSec(rest) : 'Aus'}
              </span>
              <RoundStep label="Pause verlängern" disabled={rest >= REST_MAX} onClick={() => updateProfile({ rest_seconds: stepRest(rest, 1) })}>
                <Plus size={17} strokeWidth={2.6} />
              </RoundStep>
            </div>
          </Row>
        </div>
        <div className="border-t border-line">
          <PushSetting uid={session?.user.id} />
        </div>
        <button
          onClick={() => {
            setWeightInput(bodyWeight ? String(bodyWeight).replace('.', ',') : '')
            setEditWeight(true)
          }}
          className="block w-full border-t border-line text-left active:bg-surface-2"
        >
          <Row icon={<Scale size={19} />} label="Körpergewicht" hint="Für Klimmzüge, Dips & Co.">
            <span className={cn('shrink-0 text-[16px] font-semibold', bodyWeight ? 'text-fg' : 'text-fg-3')}>
              {bodyWeight ? fmtKg(bodyWeight) : 'Optional'}
            </span>
            <ChevronRight size={18} className="shrink-0 text-fg-3" />
          </Row>
        </button>
        <Link to="/profil/uebungen" className="block border-t border-line">
          <Row icon={<Dumbbell size={19} />} label="Übungen verwalten" hint="Ausblenden, anlegen, bearbeiten">
            <ChevronRight size={18} className="text-fg-3" />
          </Row>
        </Link>
      </Group>

      <Group title="Feed">
        <Link to="/feed/freunde" className="block">
          <Row icon={<Users size={19} />} label="Freunde" hint="Einladen, Code eingeben, verwalten">
            <ChevronRight size={18} className="text-fg-3" />
          </Row>
        </Link>
        <div className="border-t border-line px-4 pb-4 pt-3">
          <div className="mb-2.5 flex items-center gap-3">
            <IconBubble>
              <Share2 size={19} />
            </IconBubble>
            <div className="min-w-0">
              <p className="text-[16px] font-semibold">Trainings teilen</p>
              <p className="text-[13px] leading-snug text-fg-3">
                {profile?.share_mode === 'auto'
                  ? 'Jedes beendete Training und jeder neue Lauf erscheinen im Feed.'
                  : 'Du teilst einzelne Trainings selbst.'}
              </p>
            </div>
          </div>
          <Segmented
            size="sm"
            ariaLabel="Trainings teilen"
            options={[
              { value: 'auto', label: 'Automatisch' },
              { value: 'manual', label: 'Nur von Hand' },
            ]}
            value={profile?.share_mode ?? 'manual'}
            onChange={(v) => updateProfile({ share_mode: v })}
          />
        </div>
        <div className="border-t border-line">
          <Row icon={<Heart size={19} />} label="Feed-Mitteilungen" hint="Likes, Kommentare, neue Freunde">
            <Switch
              checked={profile?.notify_social ?? true}
              onChange={(v) => updateProfile({ notify_social: v })}
              label="Mitteilungen bei Likes, Kommentaren und neuen Freunden"
            />
          </Row>
        </div>
      </Group>

      <Group title="Darstellung">
        <div className="p-4">
          <ThemeSwitch value={theme} onChange={setTheme} />
        </div>
      </Group>

      <Group title="Daten">
        <button onClick={doExport} disabled={exporting} className="block w-full text-left active:bg-surface-2">
          <Row icon={<FileDown size={19} />} label="Als CSV exportieren" hint="Für Excel/Numbers – und als Backup">
            <ChevronRight size={18} className="text-fg-3" />
          </Row>
        </button>
        <div className="border-t border-line">
          <Row
            icon={outbox || status === 'offline' ? <CloudOff size={19} /> : <Cloud size={19} />}
            label={outbox ? `${outbox} ${outbox === 1 ? 'Änderung wartet' : 'Änderungen warten'}` : 'Alles synchronisiert'}
            hint={outbox ? 'Wird automatisch hochgeladen, sobald du online bist' : 'Deine Daten sind sicher in der Cloud'}
          >
            <button
              onClick={() => {
                haptic()
                void syncNow()
              }}
              aria-label="Jetzt synchronisieren"
              className="flex size-11 items-center justify-center rounded-full text-fg-2 active:bg-surface-2"
            >
              <RefreshCw size={19} className={cn(status === 'syncing' && 'animate-spin')} />
            </button>
          </Row>
        </div>
      </Group>

      <Button variant="outline" size="lg" full className="mt-8 text-danger" icon={<LogOut size={19} />} onClick={() => setConfirmLogout(true)}>
        Abmelden
      </Button>
      <p className="mt-6 text-center text-[12px] text-fg-3">Satzbuch · Deine Daten sieht nur du – im Feed nur, was du teilst.</p>

      <Sheet
        open={editName}
        onClose={() => setEditName(false)}
        title="Anzeigename"
        footer={
          <Button size="lg" full onClick={saveName}>
            Speichern
          </Button>
        }
      >
        <TextField
          label="Name"
          value={name}
          maxLength={40}
          autoCapitalize="words"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && saveName()}
          className="pt-3"
        />
      </Sheet>

      <Sheet
        open={editWeight}
        onClose={() => setEditWeight(false)}
        title="Körpergewicht"
        footer={
          <div className={cn('grid gap-2.5', bodyWeight != null ? 'grid-cols-[auto_1fr]' : 'grid-cols-1')}>
            {bodyWeight != null && (
              <Button
                variant="ghost"
                size="lg"
                onClick={() => {
                  updateProfile({ body_weight_kg: null })
                  setEditWeight(false)
                  toast.info('Körpergewicht entfernt')
                }}
              >
                Entfernen
              </Button>
            )}
            <Button size="lg" full onClick={saveWeight}>
              Speichern
            </Button>
          </div>
        }
      >
        <p className="pt-1 text-[15px] leading-snug text-fg-2">
          Bei Übungen wie Klimmzügen oder Dips zählt dann Körpergewicht + Zusatzgewicht ins bewegte Gewicht – auch für
          frühere Trainings. Rekorde bleiben unverändert.
        </p>
        <TextField
          label="Gewicht in kg"
          value={weightInput}
          inputMode="decimal"
          placeholder="z. B. 80"
          autoComplete="off"
          onChange={(e) => setWeightInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && saveWeight()}
          className="pt-4"
        />
      </Sheet>

      <ConfirmSheet
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        title="Abmelden?"
        message={
          outbox
            ? `Achtung: ${outbox} ${outbox === 1 ? 'Änderung ist' : 'Änderungen sind'} noch nicht hochgeladen und ${outbox === 1 ? 'geht' : 'gehen'} beim Abmelden verloren. Verbinde dich besser erst mit dem Internet.`
            : 'Deine Daten bleiben in der Cloud gespeichert. Du kannst dich jederzeit wieder anmelden.'
        }
        confirmLabel="Abmelden"
        destructive
        onConfirm={() => void logout()}
      />
    </Page>
  )
}

const PUSH_HINT: Record<PushState, string> = {
  on: 'Auch bei gesperrtem iPhone',
  off: 'Auch bei gesperrtem iPhone',
  install: 'Nur in der App vom Home-Bildschirm',
  denied: 'In den Einstellungen blockiert',
  unsupported: 'Von diesem Browser nicht unterstützt',
}

/** Schalter für die Push-Mitteilung am Ende der Satzpause */
function PushSetting({ uid }: { uid: string | undefined }) {
  const restRunning = useSession((s) => Boolean(s.rest))
  const [state, setState] = useState<PushState>(() => getPushState(uid))
  const [busy, setBusy] = useState(false)

  // Neu prüfen, z. B. nach dem Zurückkommen aus den iPhone-Einstellungen
  useEffect(() => {
    const update = () => setState(getPushState(uid))
    update()
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [uid])

  const explain = () => {
    if (state === 'install')
      toast.info(
        'Erst zum Home-Bildschirm hinzufügen',
        'Mitteilungen gibt es auf dem iPhone nur in der App vom Home-Bildschirm (ab iOS 16.4): Safari → Teilen → „Zum Home-Bildschirm“.',
      )
    else if (state === 'denied')
      toast.info('Mitteilungen sind blockiert', 'Erlaube sie in den iPhone-Einstellungen unter Mitteilungen → Satzbuch.')
    else if (state === 'unsupported') toast.info('Nicht unterstützt', 'Dieser Browser kann keine Mitteilungen empfangen.')
  }

  const toggle = (on: boolean) => {
    if (!uid || busy) return
    if (!on) {
      setState('off')
      void disablePush(uid).catch(() => undefined)
      return
    }
    setBusy(true)
    // enablePush fragt sofort (noch im Tippen) nach der Erlaubnis – iOS verlangt das
    enablePush(uid)
      .then((next) => {
        setState(next)
        if (next === 'on') toast.success('Mitteilungen aktiv', 'Du bekommst eine Nachricht, sobald die Pause vorbei ist.')
        else if (next === 'denied')
          toast.error('Mitteilungen blockiert', 'Erlaube sie in den iPhone-Einstellungen unter Mitteilungen → Satzbuch.')
      })
      .catch((e: unknown) => toast.error('Hat nicht geklappt', e instanceof Error ? e.message : 'Bitte versuch es noch einmal.'))
      .finally(() => setBusy(false))
  }

  const test = () => {
    haptic()
    if (restRunning) return toast.info('Gerade läuft eine Pause', 'Teste die Mitteilung, wenn keine Pause läuft.')
    sendTestPush(5)
      .then(() =>
        toast.info('Test läuft', 'Sperr jetzt dein iPhone oder wechsle zum Home-Bildschirm – in 5 bis 10 Sekunden kommt die Mitteilung.'),
      )
      .catch(() => toast.error('Test nicht möglich', 'Bist du online?'))
  }

  const available = state === 'on' || state === 'off'
  return (
    <>
      <div onClick={available ? undefined : explain} className={cn(!available && 'cursor-pointer active:bg-surface-2')}>
        <Row icon={<Bell size={19} />} label="Mitteilung bei Pausenende" hint={PUSH_HINT[state]}>
          <Switch
            checked={state === 'on'}
            disabled={!available || busy || !uid}
            onChange={toggle}
            label="Mitteilung bei Pausenende"
          />
        </Row>
      </div>
      {state === 'on' && (
        <div className="-mt-2 pb-2 pl-[64px] pr-4">
          <button onClick={test} className="flex h-11 items-center text-[15px] font-semibold text-accent-fg">
            Test-Mitteilung senden
          </button>
        </div>
      )}
    </>
  )
}

function ThemeSwitch({ value, onChange }: { value: ThemePref; onChange: (v: ThemePref) => void }) {
  const opts: { value: ThemePref; label: string; icon: ReactNode }[] = [
    { value: 'system', label: 'System', icon: <Monitor size={20} /> },
    { value: 'light', label: 'Hell', icon: <Sun size={20} /> },
    { value: 'dark', label: 'Dunkel', icon: <Moon size={20} /> },
  ]
  return (
    <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Darstellung">
      {opts.map((o) => (
        <motion.button
          key={o.value}
          whileTap={{ scale: 0.96 }}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => {
            haptic()
            onChange(o.value)
          }}
          className={cn(
            'flex h-[72px] flex-col items-center justify-center gap-1.5 rounded-[16px] text-[14px] font-semibold transition-colors',
            value === o.value ? 'bg-fg text-bg' : 'bg-surface-2 text-fg-2',
          )}
        >
          {o.icon}
          {o.label}
        </motion.button>
      ))}
    </div>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-7">
      <h2 className="mb-2 px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-fg-3">{title}</h2>
      <div className="card overflow-hidden">{children}</div>
    </section>
  )
}

function IconBubble({ children }: { children: ReactNode }) {
  return <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-surface-2 text-fg-2">{children}</span>
}

function Row({ icon, label, hint, children }: { icon: ReactNode; label: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-[64px] items-center gap-3 px-4 py-3">
      <IconBubble>{icon}</IconBubble>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[16px] font-semibold">{label}</p>
        {hint && <p className="line-clamp-2 text-[13px] leading-snug text-fg-3">{hint}</p>}
      </div>
      {children}
    </div>
  )
}

function RoundStep({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <motion.button
      whileTap={{ scale: 0.88 }}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        haptic()
        onClick()
      }}
      className="flex size-11 items-center justify-center rounded-full bg-surface-2 text-fg disabled:opacity-35"
    >
      {children}
    </motion.button>
  )
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[18px] bg-surface px-3 py-3 ring-1 ring-line">
      <p className="text-[12px] font-semibold uppercase tracking-[0.05em] text-fg-3">{label}</p>
      <p className="font-display mt-0.5 truncate text-[20px] font-bold tracking-tight">{value}</p>
    </div>
  )
}
