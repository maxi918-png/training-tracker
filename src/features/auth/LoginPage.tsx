import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Button } from '../../components/ui/Button'
import { TextField } from '../../components/ui/TextField'
import { authErrorMessage } from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import { AuthLayout, FormError } from './AuthLayout'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Anmelden · Satzbuch'
    const linkError = sessionStorage.getItem('satzbuch-auth-error')
    if (linkError) {
      sessionStorage.removeItem('satzbuch-auth-error')
      setError(/expired|invalid/i.test(linkError) ? 'Der Link ist abgelaufen oder wurde schon benutzt. Fordere einfach einen neuen an.' : linkError)
    }
  }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!email.trim() || !password) return setError('Bitte gib E-Mail und Passwort ein.')
    setBusy(true)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) setError(authErrorMessage(error))
    // Erfolg: Der Auth-Listener leitet automatisch weiter.
  }

  return (
    <AuthLayout
      title="Willkommen zurück"
      subtitle="Melde dich an und mach da weiter, wo du aufgehört hast."
      footer={
        <>
          Noch kein Konto?{' '}
          <Link to="/registrieren" className="font-semibold text-accent-fg">
            Jetzt registrieren
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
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
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Dein Passwort"
        />
        <div className="-mt-1 flex justify-end">
          <Link to="/passwort-vergessen" state={{ email }} className="px-1 py-2 text-[15px] font-medium text-fg-2">
            Passwort vergessen?
          </Link>
        </div>
        <FormError message={error} />
        <Button type="submit" size="lg" full loading={busy}>
          Anmelden
        </Button>
      </form>
    </AuthLayout>
  )
}
