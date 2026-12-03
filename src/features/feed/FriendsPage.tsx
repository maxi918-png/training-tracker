import { motion } from 'motion/react'
import { Check, Copy, RefreshCw, Share2, UserMinus, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { Page } from '../../components/layout/Page'
import { Button } from '../../components/ui/Button'
import { CardSkeleton, EmptyState } from '../../components/ui/Feedback'
import { ConfirmSheet, Sheet } from '../../components/ui/Sheet'
import {
  loadFriends,
  myFriendCode,
  previewFriendCode,
  redeemFriendCode,
  regenerateFriendCode,
  removeFriend,
  useFeed,
  type Friend,
} from '../../data/feed'
import { formatCode, inviteLink, isValidCode, normalizeCode } from '../../lib/feed'
import { haptic } from '../../lib/haptics'
import { toast } from '../../lib/toast'
import { cn } from '../../lib/cn'
import { Avatar } from './Avatar'

const monthFmt = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' })

/** Teilen-Menü des iPhones mit Code und Link – sonst Code kopieren */
async function shareInvite(code: string) {
  const text = `Trainier mit mir in Satzbuch! 💪\nÖffne Satzbuch → Feed → Freunde und gib meinen Code ein: ${formatCode(code)}`
  const url = inviteLink(code)
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Satzbuch', text, url })
      return
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return
    }
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`)
    toast.success('Einladung kopiert', 'Füg sie in WhatsApp oder iMessage ein.')
  } catch {
    toast.info(`Dein Code: ${formatCode(code)}`)
  }
}

function useMyCode(enabled: boolean) {
  const [code, setCode] = useState<string | null>(null)
  useEffect(() => {
    if (!enabled || code) return
    void myFriendCode().then(setCode)
  }, [enabled, code])
  return [code, setCode] as const
}

function CodeCard({ code, onRegenerate }: { code: string | null; onRegenerate?: () => void }) {
  return (
    <div className="rounded-[20px] bg-surface-2 p-4 text-center">
      <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-fg-3">Dein Freundes-Code</p>
      <p className="font-display mt-1 text-[32px] font-bold tracking-[0.08em]">{code ? formatCode(code) : '····-····'}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button icon={<Share2 size={18} />} disabled={!code} onClick={() => code && void shareInvite(code)}>
          Einladen
        </Button>
        <Button
          variant="secondary"
          icon={<Copy size={18} />}
          disabled={!code}
          onClick={async () => {
            if (!code) return
            try {
              await navigator.clipboard.writeText(formatCode(code))
              haptic()
              toast.success('Code kopiert')
            } catch {
              toast.info(`Dein Code: ${formatCode(code)}`)
            }
          }}
        >
          Kopieren
        </Button>
      </div>
      {onRegenerate && (
        <button onClick={onRegenerate} className="mt-2 inline-flex h-11 items-center gap-1.5 px-2 text-[13px] font-semibold text-fg-3">
          <RefreshCw size={14} /> Neuen Code erzeugen
        </button>
      )}
    </div>
  )
}

/** Einladen als Fenster (aus dem Feed heraus) */
export function InviteSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [code] = useMyCode(open)
  return (
    <Sheet open={open} onClose={onClose} title="Freunde einladen" description="Schick deinen Code per WhatsApp oder iMessage.">
      <div className="pb-2 pt-3">
        <CodeCard code={code} />
        <p className="mt-3 px-1 text-[13px] leading-snug text-fg-3">
          Dein Freund öffnet Satzbuch, tippt im Feed auf <b>Freunde</b> und gibt den Code ein – fertig. Ihr seht dann gegenseitig
          eure geteilten Trainings.
        </p>
      </div>
    </Sheet>
  )
}

/** Code eines Freundes eingeben – zeigt vor dem Bestätigen, wem er gehört */
function RedeemCard({ autoFocus }: { autoFocus?: boolean }) {
  const [value, setValue] = useState('')
  const [preview, setPreview] = useState<{ name: string; own: boolean; already: boolean } | null | 'none'>(null)
  const [busy, setBusy] = useState(false)
  const code = normalizeCode(value)

  useEffect(() => {
    setPreview(null)
    if (!isValidCode(code)) return
    let alive = true
    void previewFriendCode(code).then((r) => {
      if (!alive) return
      if (r.error) return setPreview(null)
      setPreview(r.row ? { name: r.row.display_name, own: r.row.own, already: r.row.already_friends } : 'none')
    })
    return () => {
      alive = false
    }
  }, [code])

  const redeem = async () => {
    setBusy(true)
    const r = await redeemFriendCode(code)
    setBusy(false)
    if (!r.ok) return toast.error(r.message)
    haptic('success')
    toast.success(`Du bist jetzt mit ${r.name} befreundet`, 'Ihr seht ab sofort eure geteilten Trainings.')
    setValue('')
  }

  return (
    <section className="card mt-3 p-5">
      <h2 className="text-[17px] font-bold tracking-tight">Code eines Freundes eingeben</h2>
      <input
        value={formatCode(code)}
        onChange={(e) => setValue(e.target.value)}
        autoFocus={autoFocus}
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        placeholder="XXXX-XXXX"
        aria-label="Freundes-Code"
        className="font-display mt-3 h-14 w-full rounded-[16px] bg-surface-2 px-4 text-center text-[24px] font-bold tracking-[0.12em] outline-none focus:ring-2 focus:ring-accent-fg/60"
      />
      <div className="mt-2 min-h-[22px] px-1 text-center text-[14px]">
        {preview === 'none' && <span className="text-danger">Diesen Code gibt es nicht.</span>}
        {preview && preview !== 'none' && preview.own && <span className="text-fg-2">Das ist dein eigener Code.</span>}
        {preview && preview !== 'none' && !preview.own && preview.already && (
          <span className="text-fg-2">Du bist schon mit {preview.name} befreundet.</span>
        )}
        {preview && preview !== 'none' && !preview.own && !preview.already && (
          <span className="flex items-center justify-center gap-1.5 font-semibold text-accent-fg">
            <Check size={16} /> Code von {preview.name}
          </span>
        )}
      </div>
      <Button
        size="lg"
        full
        className="mt-2"
        disabled={busy || !preview || preview === 'none' || preview.own || preview.already}
        onClick={() => void redeem()}
      >
        {preview && preview !== 'none' && !preview.own && !preview.already ? `Mit ${preview.name} befreunden` : 'Freund hinzufügen'}
      </Button>
    </section>
  )
}

export default function FriendsPage() {
  const friends = useFeed((s) => s.friends)
  const location = useLocation()
  const focusCode = Boolean((location.state as { code?: boolean } | null)?.code)
  const [code, setCode] = useMyCode(true)
  const [confirmNew, setConfirmNew] = useState(false)
  const [remove, setRemove] = useState<Friend | null>(null)
  const others = (friends ?? []).filter((f) => !f.is_self)

  useEffect(() => {
    void loadFriends()
  }, [])

  return (
    <Page title="Freunde" backTo="/feed" subtitle="Freunde sehen deine geteilten Trainings – und du ihre.">
      <section className="card mt-2 p-4">
        <CodeCard code={code} onRegenerate={() => setConfirmNew(true)} />
      </section>

      <RedeemCard autoFocus={focusCode} />

      <h2 className="mb-2 mt-7 px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-fg-3">
        {others.length ? `${others.length} ${others.length === 1 ? 'Freund' : 'Freunde'}` : 'Deine Freunde'}
      </h2>
      {friends == null ? (
        <CardSkeleton lines={2} />
      ) : others.length === 0 ? (
        <EmptyState icon={<Users size={28} />} title="Noch keine Freunde" text="Lade jemanden mit deinem Code ein oder gib seinen Code ein." />
      ) : (
        <div className="card overflow-hidden">
          {others.map((f, i) => (
            <motion.div key={f.user_id} layout className={cn('flex items-center gap-3 px-4 py-3', i > 0 && 'border-t border-line')}>
              <Avatar name={f.display_name} userId={f.user_id} size={48} ring={f.weekly_goal ? f.week_count / f.weekly_goal : 0} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[16px] font-semibold">{f.display_name}</p>
                <p className="truncate text-[13px] text-fg-3">
                  Diese Woche {f.week_count}/{f.weekly_goal}
                  {f.since ? ` · seit ${monthFmt.format(new Date(f.since))}` : ''}
                </p>
              </div>
              <button
                onClick={() => setRemove(f)}
                aria-label={`${f.display_name} entfernen`}
                className="flex size-11 items-center justify-center rounded-full text-fg-3 active:bg-surface-2"
              >
                <UserMinus size={19} />
              </button>
            </motion.div>
          ))}
        </div>
      )}

      <ConfirmSheet
        open={confirmNew}
        onClose={() => setConfirmNew(false)}
        title="Neuen Code erzeugen?"
        message="Dein bisheriger Code funktioniert dann nicht mehr. Bestehende Freundschaften bleiben."
        confirmLabel="Neuer Code"
        onConfirm={() => {
          void regenerateFriendCode().then((c) => {
            if (c) {
              setCode(c)
              toast.success('Neuer Code erstellt')
            }
          })
        }}
      />
      <ConfirmSheet
        open={Boolean(remove)}
        onClose={() => setRemove(null)}
        title={`${remove?.display_name ?? ''} entfernen?`}
        message="Ihr seht dann gegenseitig keine Beiträge mehr. Über einen Code könnt ihr euch jederzeit wieder verbinden."
        confirmLabel="Entfernen"
        destructive
        onConfirm={() => {
          if (remove) void removeFriend(remove.user_id).then((ok) => ok && toast.info(`${remove.display_name} entfernt`))
        }}
      />
    </Page>
  )
}
