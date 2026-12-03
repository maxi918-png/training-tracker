import { create } from 'zustand'
import { isAuthApiError, type AuthError, type Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { endSession, startSession } from '../data/store'
import { refreshPush } from './push'

type AuthStatus = 'loading' | 'signedIn' | 'signedOut'

interface AuthState {
  status: AuthStatus
  session: Session | null
  /** true, wenn die App über einen Link zum Zurücksetzen des Passworts geöffnet wurde */
  recovery: boolean
  setRecovery: (v: boolean) => void
}

export const useAuth = create<AuthState>((set) => ({
  status: 'loading',
  session: null,
  recovery: false,
  setRecovery: (recovery) => set({ recovery }),
}))

let pushRefreshedFor: string | null = null

function apply(session: Session | null) {
  useAuth.setState({ session, status: session ? 'signedIn' : 'signedOut' })
  if (session) {
    void startSession(session.user.id)
    // Geräte-Anmeldung für Push-Mitteilungen einmal pro Start auffrischen
    const uid = session.user.id
    if (pushRefreshedFor !== uid) {
      pushRefreshedFor = uid
      setTimeout(() => void refreshPush(uid), 4000)
    }
  } else {
    pushRefreshedFor = null
    endSession(false)
  }
}

/**
 * Links aus Supabase-Mails (z. B. „Passwort zurücksetzen“) enthalten die Tokens im
 * URL-Fragment: #access_token=…&refresh_token=…&type=recovery
 * Weil die App selbst das Fragment für das Routing nutzt, werten wir es hier aus.
 */
async function consumeAuthFragment(): Promise<void> {
  const hash = window.location.hash.replace(/^#\/?/, '')
  if (!/(^|&)(access_token|error_description)=/.test(hash)) return
  const params = new URLSearchParams(hash)
  const clean = () => history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/`)
  const error = params.get('error_description')
  if (error) {
    clean()
    useAuth.setState({ recovery: false })
    sessionStorage.setItem('satzbuch-auth-error', error.replace(/\+/g, ' '))
    return
  }
  const access_token = params.get('access_token')
  const refresh_token = params.get('refresh_token')
  const type = params.get('type')
  clean()
  if (access_token && refresh_token) {
    await supabase.auth.setSession({ access_token, refresh_token })
    if (type === 'recovery') {
      useAuth.setState({ recovery: true })
      history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/passwort-neu`)
    }
  }
}

let installed = false

/** Gespeicherte Sitzung direkt lesen – funktioniert auch ohne Netz und mit abgelaufenem Token. */
function storedSession(): Session | null {
  try {
    const raw = localStorage.getItem('satzbuch-auth')
    const parsed = raw ? (JSON.parse(raw) as Session) : null
    return parsed?.user?.id && parsed.refresh_token ? parsed : null
  } catch {
    return null
  }
}

export async function initAuth() {
  if (installed) return
  installed = true
  await consumeAuthFragment()

  // Sofort mit der gespeicherten Sitzung starten: Die App ist dann auch im Funkloch
  // benutzbar, statt auf das Erneuern des Tokens zu warten.
  const stored = storedSession()
  if (stored) apply(stored)

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') useAuth.setState({ recovery: true })
    if (event === 'INITIAL_SESSION') return
    // Nicht im Callback awaiten (Supabase-Empfehlung) – Arbeit asynchron anstoßen
    setTimeout(() => apply(session), 0)
  })

  const { data, error } = await supabase.auth.getSession()
  if (data.session) apply(data.session)
  // Nur abmelden, wenn der Server die Sitzung wirklich ablehnt – nicht bei fehlendem Netz
  else if (!stored || (error && isAuthApiError(error))) apply(null)
}

/* ------------------------------------------------------------------ */
/*  Verständliche Fehlermeldungen                                      */
/* ------------------------------------------------------------------ */

export function authErrorMessage(error: AuthError | Error | null | undefined): string {
  if (!error) return 'Unbekannter Fehler.'
  const code = 'code' in error ? (error.code as string | undefined) : undefined
  const msg = error.message ?? ''
  switch (code) {
    case 'invalid_credentials':
      return 'E-Mail oder Passwort ist falsch.'
    case 'user_already_exists':
    case 'email_exists':
      return 'Für diese E-Mail-Adresse gibt es schon ein Konto. Melde dich stattdessen an.'
    case 'weak_password':
      return 'Das Passwort ist zu schwach. Nimm mindestens 8 Zeichen.'
    case 'email_not_confirmed':
      return 'Bitte bestätige zuerst deine E-Mail-Adresse über den Link in der Mail.'
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'Zu viele Versuche. Bitte warte ein paar Minuten und versuch es dann noch einmal.'
    case 'otp_expired':
      return 'Der Code ist ungültig oder abgelaufen. Fordere einfach einen neuen an.'
    case 'same_password':
      return 'Das neue Passwort muss sich vom alten unterscheiden.'
    case 'email_address_invalid':
      return 'Diese E-Mail-Adresse ist ungültig.'
    case 'email_address_not_authorized':
      return 'An diese Adresse kann Supabase noch keine E-Mails senden. Der Admin muss dafür einen eigenen E-Mail-Dienst (SMTP) einrichten.'
    case 'signup_disabled':
      return 'Neue Registrierungen sind gerade deaktiviert.'
    case 'session_not_found':
    case 'refresh_token_not_found':
      return 'Deine Sitzung ist abgelaufen. Bitte melde dich neu an.'
  }
  if (/fetch|network|load failed/i.test(msg)) return 'Keine Verbindung zum Server. Prüfe deine Internetverbindung.'
  if (/invalid login/i.test(msg)) return 'E-Mail oder Passwort ist falsch.'
  if (/rate limit/i.test(msg)) return 'Zu viele Versuche. Bitte warte ein paar Minuten.'
  return msg || 'Unbekannter Fehler.'
}
