import { motion } from 'motion/react'
import {
  ChevronRight,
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
  Sun,
  Target,
  Timer,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { format, parseISO } from 'date-fns'
import { de } from 'date-fns/locale'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { ConfirmSheet, Sheet } from '../../components/ui/Sheet'
import { Segmented } from '../../components/ui/Segmented'
import { TextField } from '../../components/ui/TextField'
import { updateProfile } from '../../data/actions'
import { useSession } from '../../data/session'
import { useSettings, type ThemePref } from '../../data/settings'
import { endSession, syncNow, useData } from '../../data/store'
import { useIndex, useProfile } from '../../data/useIndex'
import { useAuth } from '../../lib/auth'
import { exportCsv } from '../../lib/csv'
import { fmtInt, fmtVolume } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { supabase } from '../../lib/supabase'
import { toast } from '../../lib/toast'
import { cn } from '../../lib/cn'

const REST_OPTIONS = [
  { value: '0', label: 'Aus' },
  { value: '60', label: '1:00' },
  { value: '90', label: '1:30' },
  { value: '120', label: '2:00' },
  { value: '180', label: '3:00' },
]

export default function ProfilePage() {
  const profile = useProfile()
  const session = useAuth((s) => s.session)
  const index = useIndex()
  const { theme, setTheme, restSeconds, setRestSeconds } = useSettings()
  const outbox = useData((s) => s.outbox.length)
  const status = useData((s) => s.status)
  const [editName, setEditName] = useState(false)
  const [name, setName] = useState('')
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [exporting, setExporting] = useState(false)

  const displayName = profile?.display_name ?? (session?.user.user_metadata?.display_name as string | undefined) ?? 'Du'
  const initials = displayName
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
  const goal = profile?.weekly_goal ?? 3
  const totalSets = index.workouts.reduce((s, w) => s + w.setCount, 0)
  const totalVolume = index.workouts.reduce((s, w) => s + w.volume, 0)

  const saveName = () => {
    const clean = name.trim().replace(/\s+/g, ' ')
    if (!clean) return toast.error('Bitte gib einen Namen ein.')
    if (clean.length > 40) return toast.error('Höchstens 40 Zeichen.')
    updateProfile({ display_name: clean })
    setEditName(false)
    toast.success('Name gespeichert')
  }

  const doExport = async () => {
    setExporting(true)
    try {
      if (totalSets === 0) {
        toast.info('Noch nichts zu exportieren', 'Trag zuerst ein paar Sätze ein.')
        return
      }
      const result = await exportCsv(useData.getState().local)
      if (result === 'downloaded') toast.success('Export erstellt', 'Die CSV-Datei liegt in deinen Downloads.')
    } finally {
      setExporting(false)
    }
  }

  const logout = async () => {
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
        <MiniStat label="Trainings" value={fmtInt(index.workouts.length)} />
        <MiniStat label="Sätze" value={fmtInt(totalSets)} />
        <MiniStat label="Bewegt" value={fmtVolume(totalVolume)} />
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
        <div className="px-4 pb-4 pt-1">
          <div className="mb-2 flex items-center gap-3">
            <IconBubble>
              <Timer size={19} />
            </IconBubble>
            <div>
              <p className="text-[16px] font-semibold">Pausen-Timer</p>
              <p className="text-[13px] text-fg-3">Startet automatisch nach jedem Satz</p>
            </div>
          </div>
          <Segmented size="sm" options={REST_OPTIONS} value={String(restSeconds)} onChange={(v) => setRestSeconds(Number(v))} ariaLabel="Pausen-Timer" />
        </div>
        <Link to="/profil/uebungen" className="block border-t border-line">
          <Row icon={<Dumbbell size={19} />} label="Eigene Übungen" hint="Anlegen, umbenennen, löschen">
            <ChevronRight size={18} className="text-fg-3" />
          </Row>
        </Link>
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
      <p className="mt-6 text-center text-[12px] text-fg-3">Satzbuch · Deine Daten sieht nur du.</p>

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
        {hint && <p className="truncate text-[13px] text-fg-3">{hint}</p>}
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
