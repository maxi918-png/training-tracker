import { Component, type ErrorInfo, type ReactNode } from 'react'

interface State {
  error: Error | null
}

/** Fängt unerwartete Fehler ab und zeigt eine verständliche Seite statt eines leeren Bildschirms. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Satzbuch: unerwarteter Fehler', error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 text-center">
        <p className="text-[48px]">🏋️</p>
        <h1 className="mt-4 text-[26px] font-bold tracking-tight">Da ist etwas schiefgelaufen</h1>
        <p className="mt-3 text-[16px] leading-relaxed text-fg-2">
          Keine Sorge, deine eingetragenen Sätze sind im Gerät gespeichert. Lade die App einfach neu.
        </p>
        <button
          onClick={() => window.location.reload()}
          className="mt-8 h-14 rounded-[18px] bg-accent text-[17px] font-semibold text-accent-ink"
        >
          Neu laden
        </button>
        <p className="mt-6 break-words text-[12px] text-fg-3">{this.state.error.message}</p>
      </div>
    )
  }
}
