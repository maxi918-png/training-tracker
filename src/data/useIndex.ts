import { buildIndex, type DataIndex } from '../lib/analytics'
import { analyzeRuns, type RunAnalysis } from '../lib/running'
import type { Snapshot } from '../lib/types'
import { useData } from './store'

// Ein gemeinsamer Cache: Der Index wird nur neu berechnet, wenn sich die Daten ändern.
let cache: { snap: Snapshot; index: DataIndex } | null = null
// Das Lauf-Modell (Kalman-Glätter) nur neu rechnen, wenn sich die Läufe ändern –
// nicht bei jedem eingetragenen Satz.
let runCache: { runs: Snapshot['runs']; analysis: RunAnalysis } | null = null

export function getIndex(snap: Snapshot): DataIndex {
  if (cache?.snap !== snap) {
    const runs = snap.runs ?? {}
    if (runCache?.runs !== runs) runCache = { runs, analysis: analyzeRuns(Object.values(runs)) }
    cache = { snap, index: buildIndex(snap, new Date(), runCache.analysis) }
  }
  return cache.index
}

export function useIndex(): DataIndex {
  return getIndex(useData((s) => s.local))
}

export const useReady = () => useData((s) => s.ready)
export const useProfile = () => useData((s) => s.local.profile)
