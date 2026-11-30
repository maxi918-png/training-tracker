import { create } from 'zustand'

export type ToastKind = 'info' | 'success' | 'error' | 'record'

export interface Toast {
  id: number
  kind: ToastKind
  title: string
  message?: string
}

interface ToastState {
  toasts: Toast[]
  push: (t: Omit<Toast, 'id'>, durationMs?: number) => void
  dismiss: (id: number) => void
}

let nextId = 1

export const useToasts = create<ToastState>((set, get) => ({
  toasts: [],
  push: (t, durationMs = 3200) => {
    const id = nextId++
    // höchstens zwei gleichzeitig, neueste oben
    set({ toasts: [{ ...t, id }, ...get().toasts].slice(0, 2) })
    setTimeout(() => get().dismiss(id), durationMs)
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}))

export const toast = {
  info: (title: string, message?: string) => useToasts.getState().push({ kind: 'info', title, message }),
  success: (title: string, message?: string) => useToasts.getState().push({ kind: 'success', title, message }),
  error: (title: string, message?: string) => useToasts.getState().push({ kind: 'error', title, message }, 5000),
  record: (title: string, message?: string) => useToasts.getState().push({ kind: 'record', title, message }, 4200),
}
