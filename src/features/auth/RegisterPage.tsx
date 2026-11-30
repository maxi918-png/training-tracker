import { MailCheck } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/Feedback'
import { TextField } from '../../components/ui/TextField'
import { authErrorMessage } from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import { AuthLayout, FormError } from './AuthLayout'

export const MIN_PASSWORD = 8

export default function RegisterPage() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [needsConfirm, setNeedsConfirm] = useState(false)

  useEffect(() => {
    document.title = 'Registrieren · Satzbuch'
  }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const displayName = name.trim().replace(/\s+/g, ' ')
    if (!displayName) return setError('Wie sollen wir dich nennen? Bitte gib einen Namen ein.')
    if (displayName.length > 40) return setError('Der Name darf höchstens 40 Zeichen lang sein.')
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Bitte gib eine gültige E-Mail-Adresse ein.')
    if (password.length < MIN_PASSWORD) return setError(`Das Passwort muss mindestens ${MIN_PASSWORD} Zeichen lang sein.`)

    setBusy(true)
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { display_name: displayName },
        emailRedirectTo: `${window.location.origin}${window.location.pathname}`,
      },
    })
    setBusy(false)
    if (error) return setError(authErrorMessage(error))
    // Bei aktiver E-Mail-Bestätigung liefert Supabase für bereits registrierte Adressen einen Nutzer ohne Identitäten
    if (data.user && data.user.identities?.length === 0) {
      return setError('Für diese E-Mail-Adresse gibt es schon ein Konto. Melde dich stattdessen an.')
    }
    if (!data.session) setNeedsConfirm(true)
    // Mit Session leitet der Auth-Listener automatisch weiter.
  }

  if (needsConfirm) {
    return (
      <AuthLayout title="Fast geschafft!">
        <EmptyState
          icon={<MailCheck size={32} />}
          title="Bestätige deine E-Mail"
          text={
            <>
              Wir haben dir einen Link an <strong className="text-fg">{email.trim()}</strong> geschickt. Tippe darauf und
              melde dich danach hier mit deinem Passwort an.
            </>
          }
          action={
            <Link to="/login">
              <Button size="lg" full>
                Zur Anmeldung
              </Button>
            </Link>
          }
        />
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Konto erstellen"
      subtitle="Tracke Sätze, Gewichte und Rekorde – und sieh, wie du stärker wirst."
      footer={
        <>
          Schon registriert?{' '}
          <Link to="/login" className="font-semibold text-accent-fg">
            Anmelden
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <TextField
          label="Anzeigename"
          autoComplete="nickname"
          autoCapitalize="words"
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="z. B. Max"
        />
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
        />
        <TextField
          label="Passwort"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={`Mindestens ${MIN_PASSWORD} Zeichen`}
          hint={password && password.length < MIN_PASSWORD ? `Noch ${MIN_PASSWORD - password.length} Zeichen` : undefined}
        />
        <FormError message={error} />
        <Button type="submit" size="lg" full loading={busy} className="mt-1">
          Konto erstellen
        </Button>
      </form>
    </AuthLayout>
  )
}
