import { CircleCheck, Mail } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/Feedback'
import { TextField } from '../../components/ui/TextField'
import { authErrorMessage, useAuth } from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import { toast } from '../../lib/toast'
import { AuthLayout, FormError } from './AuthLayout'
import { MIN_PASSWORD } from './RegisterPage'

const redirectUrl = () => `${window.location.origin}${window.location.pathname}`

/** Passwort vergessen: E-Mail → Code (oder Link) → neues Passwort */
export function ForgotPasswordPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const [email, setEmail] = useState<string>((location.state as { email?: string } | null)?.email ?? '')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Passwort vergessen · Satzbuch'
  }, [])

  const requestMail = async (e?: FormEvent) => {
    e?.preventDefault()
    setError(null)
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Bitte gib die E-Mail-Adresse deines Kontos ein.')
    setBusy(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirectUrl() })
    setBusy(false)
    if (error) return setError(authErrorMessage(error))
    setStep('code')
  }

  const submitCode = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const token = code.replace(/\D/g, '')
    if (token.length < 6) return setError('Bitte gib den Code aus der E-Mail ein.')
    if (password.length < MIN_PASSWORD) return setError(`Das neue Passwort muss mindestens ${MIN_PASSWORD} Zeichen lang sein.`)
    setBusy(true)
    const { error: otpError } = await supabase.auth.verifyOtp({ email: email.trim(), token, type: 'recovery' })
    if (otpError) {
      setBusy(false)
      return setError(authErrorMessage(otpError))
    }
    const { error: pwError } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (pwError) return setError(authErrorMessage(pwError))
    toast.success('Passwort geändert', 'Du bist jetzt angemeldet.')
    navigate('/', { replace: true })
  }

  if (step === 'code') {
    return (
      <AuthLayout
        title="Schau in dein Postfach"
        subtitle={
          <>
            Wir haben eine E-Mail an <strong className="text-fg">{email.trim()}</strong> geschickt.
          </>
        }
        footer={
          <button onClick={() => void requestMail()} className="font-semibold text-accent-fg" disabled={busy}>
            E-Mail erneut senden
          </button>
        }
      >
        <form onSubmit={submitCode} className="flex flex-col gap-4" noValidate>
          <TextField
            label="Code aus der E-Mail"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={10}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="123456"
            className="[&_input]:font-display [&_input]:tracking-[0.3em]"
          />
          <TextField
            label="Neues Passwort"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={`Mindestens ${MIN_PASSWORD} Zeichen`}
          />
          <FormError message={error} />
          <Button type="submit" size="lg" full loading={busy}>
            Passwort speichern
          </Button>
          <p className="rounded-[16px] bg-surface-2 px-4 py-3 text-[14px] leading-relaxed text-fg-2">
            Kein Code in der Mail, nur ein Link? Dann tippe auf den Link, leg im Browser dein neues Passwort fest und
            melde dich danach hier wieder an.
          </p>
        </form>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Passwort vergessen?"
      subtitle="Kein Problem. Gib deine E-Mail-Adresse ein, dann schicken wir dir alles Nötige."
      footer={
        <Link to="/login" className="font-semibold text-accent-fg">
          Zurück zur Anmeldung
        </Link>
      }
    >
      <form onSubmit={requestMail} className="flex flex-col gap-4" noValidate>
        <TextField
          label="E-Mail"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@beispiel.de"
          icon={<Mail size={20} />}
        />
        <FormError message={error} />
        <Button type="submit" size="lg" full loading={busy}>
          E-Mail senden
        </Button>
      </form>
    </AuthLayout>
  )
}

/** Wird nach Antippen des Links aus der „Passwort zurücksetzen“-Mail angezeigt */
export function NewPasswordPage() {
  const navigate = useNavigate()
  const { status, recovery, setRecovery } = useAuth()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  useEffect(() => {
    document.title = 'Neues Passwort · Satzbuch'
  }, [])

  if (!done && (status !== 'signedIn' || !recovery)) {
    return (
      <AuthLayout title="Link ungültig">
        <EmptyState
          icon={<Mail size={30} />}
          title="Dieser Link funktioniert nicht mehr"
          text="Fordere einfach eine neue E-Mail zum Zurücksetzen an."
          action={
            <Link to="/passwort-vergessen">
              <Button size="lg" full>
                Neue E-Mail anfordern
              </Button>
            </Link>
          }
        />
      </AuthLayout>
    )
  }

  if (done) {
    return (
      <AuthLayout title="Passwort geändert">
        <EmptyState
          icon={<CircleCheck size={32} />}
          title="Alles erledigt"
          text="Nutzt du Satzbuch über den Home-Bildschirm? Dann öffne die App dort und melde dich mit deinem neuen Passwort an."
          action={
            <Button
              size="lg"
              full
              onClick={() => {
                setRecovery(false)
                navigate('/', { replace: true })
              }}
            >
              Weiter zur App
            </Button>
          }
        />
      </AuthLayout>
    )
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (password.length < MIN_PASSWORD) return setError(`Das Passwort muss mindestens ${MIN_PASSWORD} Zeichen lang sein.`)
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) return setError(authErrorMessage(error))
    setDone(true)
  }

  return (
    <AuthLayout title="Neues Passwort" subtitle="Leg ein neues Passwort für dein Konto fest.">
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <TextField
          label="Neues Passwort"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={`Mindestens ${MIN_PASSWORD} Zeichen`}
          autoFocus
        />
        <FormError message={error} />
        <Button type="submit" size="lg" full loading={busy}>
          Passwort speichern
        </Button>
      </form>
    </AuthLayout>
  )
}
