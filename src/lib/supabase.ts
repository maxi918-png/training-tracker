import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** false, wenn .env.local bzw. die GitHub-Secrets fehlen */
export const supabaseConfigured = Boolean(url && anonKey)

export const supabase = createClient(url ?? 'http://localhost:54321', anonKey ?? 'missing-key', {
  auth: {
    // Sitzung dauerhaft im Gerät speichern und automatisch verlängern
    persistSession: true,
    autoRefreshToken: true,
    storageKey: 'satzbuch-auth',
    // Links aus E-Mails verarbeiten wir selbst (siehe auth.ts), weil die App einen HashRouter nutzt
    detectSessionInUrl: false,
    flowType: 'implicit',
  },
})
