import { motion } from 'motion/react'
import { UserPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Logo } from '../../components/Logo'
import { Button } from '../../components/ui/Button'
import { previewFriendCode, redeemFriendCode } from '../../data/feed'
import { useAuth } from '../../lib/auth'
import { formatCode, normalizeCode } from '../../lib/feed'
import { haptic } from '../../lib/haptics'
import { toast } from '../../lib/toast'
import { Avatar } from './Avatar'

export const PENDING_INVITE_KEY = 'satzbuch-invite'

/** Einladungslink #/freund/CODE – angemeldet: annehmen; abgemeldet: erst anmelden */
export default function InvitePage() {
  const { code: raw = '' } = useParams()
  const code = normalizeCode(raw)
  const status = useAuth((s) => s.status)
  const navigate = useNavigate()
  const [preview, setPreview] = useState<{ user_id: string; display_name: string; own: boolean; already_friends: boolean } | null | 'none'>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (status === 'signedOut') {
      try {
        localStorage.setItem(PENDING_INVITE_KEY, code)
      } catch {
        /* egal */
      }
      return
    }
    if (status !== 'signedIn') return
    try {
      localStorage.removeItem(PENDING_INVITE_KEY)
    } catch {
      /* egal */
    }
    void previewFriendCode(code).then((r) => setPreview(r.error ? 'none' : (r.row ?? 'none')))
  }, [status, code])

  const accept = async () => {
    setBusy(true)
    const r = await redeemFriendCode(code)
    setBusy(false)
    if (!r.ok) return toast.error(r.message)
    haptic('success')
    toast.success(`Du bist jetzt mit ${r.name} befreundet`)
    navigate('/feed', { replace: true })
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-center">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm">
        {preview && preview !== 'none' ? (
          <span className="inline-flex">
            <Avatar name={preview.display_name} userId={preview.user_id} size={88} />
          </span>
        ) : (
          <Logo className="mx-auto size-20 rounded-[22px] shadow-float" />
        )}

        {status === 'signedOut' ? (
          <>
            <h1 className="mt-6 text-[26px] font-bold tracking-tight">Einladung zu Satzbuch</h1>
            <p className="mt-2 text-[16px] text-fg-2">
              Melde dich an oder registriere dich – danach kannst du die Einladung annehmen. Code: <b>{formatCode(code)}</b>
            </p>
            <div className="mt-6 grid gap-2.5">
              <Button size="lg" full onClick={() => navigate('/registrieren')}>
                Registrieren
              </Button>
              <Button size="lg" variant="secondary" full onClick={() => navigate('/login')}>
                Anmelden
              </Button>
            </div>
            <p className="mt-4 text-[13px] text-fg-3">
              Nutzt du Satzbuch schon vom Home-Bildschirm? Dann öffne die App dort und gib im Feed unter „Freunde“ den Code ein.
            </p>
          </>
        ) : preview === 'none' ? (
          <>
            <h1 className="mt-6 text-[24px] font-bold tracking-tight">Diese Einladung gibt es nicht mehr</h1>
            <p className="mt-2 text-[16px] text-fg-2">Bitte deinen Freund um seinen aktuellen Code.</p>
            <Button size="lg" full className="mt-6" onClick={() => navigate('/feed', { replace: true })}>
              Zum Feed
            </Button>
          </>
        ) : preview ? (
          <>
            <h1 className="mt-5 text-[26px] font-bold tracking-tight">
              {preview.own ? 'Das ist deine eigene Einladung' : `${preview.display_name} lädt dich ein`}
            </h1>
            <p className="mt-2 text-[16px] text-fg-2">
              {preview.own
                ? 'Schick den Link an Freunde – sie können ihn hier annehmen.'
                : preview.already_friends
                  ? 'Ihr seid schon befreundet.'
                  : 'Werdet Freunde und seht gegenseitig eure geteilten Trainings.'}
            </p>
            <div className="mt-6 grid gap-2.5">
              {!preview.own && !preview.already_friends && (
                <Button size="lg" full icon={<UserPlus size={20} />} disabled={busy} onClick={() => void accept()}>
                  Annehmen
                </Button>
              )}
              <Button size="lg" variant="secondary" full onClick={() => navigate('/feed', { replace: true })}>
                Zum Feed
              </Button>
            </div>
          </>
        ) : (
          <p className="mt-6 text-[15px] text-fg-3">Einladung wird geprüft …</p>
        )}
      </motion.div>
    </div>
  )
}
