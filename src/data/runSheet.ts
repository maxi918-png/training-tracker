/** Steuert das (einzige) Fenster zum Eintragen und Bearbeiten von Läufen – von überall aus aufrufbar. */
import { create } from 'zustand'

interface RunSheetState {
  open: boolean
  /** Lauf bearbeiten (sonst neu) */
  runId: string | null
  /** Datum vorgeben, z. B. beim Nachtragen aus dem Kalender */
  date: string | null
  /** zählt bei jedem Öffnen hoch, damit das Formular frisch startet */
  session: number
  show: (opts?: { runId?: string; date?: string }) => void
  hide: () => void
}

export const useRunSheet = create<RunSheetState>((set, get) => ({
  open: false,
  runId: null,
  date: null,
  session: 0,
  show: (opts) => set({ open: true, runId: opts?.runId ?? null, date: opts?.date ?? null, session: get().session + 1 }),
  hide: () => set({ open: false }),
}))

export const openRunSheet = (opts?: { runId?: string; date?: string }) => useRunSheet.getState().show(opts)
