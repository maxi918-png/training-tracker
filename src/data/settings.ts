import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

export type ThemePref = 'system' | 'light' | 'dark'

/** Geräte-Einstellungen. Die Pausenzeit liegt seit Dezember 2026 im Profil (gilt auf allen Geräten). */
interface SettingsState {
  theme: ThemePref
  setTheme: (t: ThemePref) => void
}

const safeStorage = createJSONStorage(() => {
  try {
    const k = '__satzbuch_test__'
    localStorage.setItem(k, '1')
    localStorage.removeItem(k)
    return localStorage
  } catch {
    const mem = new Map<string, string>()
    return {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    }
  }
})

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      theme: 'system',
      setTheme: (theme) => set({ theme }),
    }),
    {
      name: 'satzbuch-settings',
      storage: safeStorage,
      version: 2,
      // v1 hatte zusätzlich restSeconds (jetzt im Profil) – nur das Design übernehmen
      migrate: (persisted) => {
        const theme = (persisted as { theme?: ThemePref } | null)?.theme
        return { theme: theme === 'light' || theme === 'dark' ? theme : 'system' } as SettingsState
      },
      partialize: (s) => ({ theme: s.theme }) as SettingsState,
    },
  ),
)

/* ------------------------------------------------------------------ */
/*  Theme auf das Dokument anwenden                                    */
/* ------------------------------------------------------------------ */

const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null

export function resolveTheme(pref: ThemePref): 'light' | 'dark' {
  if (pref === 'system') return media?.matches ? 'dark' : 'light'
  return pref
}

export function applyTheme(pref: ThemePref) {
  const resolved = resolveTheme(pref)
  const root = document.documentElement
  root.dataset.theme = resolved
  root.style.colorScheme = resolved
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? '#0b0c0e' : '#f4f5f1')
  document
    .querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')
    ?.setAttribute('content', resolved === 'dark' ? 'black-translucent' : 'default')
}

export function installThemeSync() {
  applyTheme(useSettings.getState().theme)
  useSettings.subscribe((s, prev) => {
    if (s.theme !== prev.theme) applyTheme(s.theme)
  })
  media?.addEventListener('change', () => applyTheme(useSettings.getState().theme))
}
