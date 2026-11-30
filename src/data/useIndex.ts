import { buildIndex, type DataIndex } from '../lib/analytics'
import type { Snapshot } from '../lib/types'
import { useData } from './store'

// Ein gemeinsamer Cache: Der Index wird nur neu berechnet, wenn sich die Daten ändern.
let cache: { snap: Snapshot; index: DataIndex } | null = null

export function getIndex(snap: Snapshot): DataIndex {
  if (cache?.snap !== snap) cache = { snap, index: buildIndex(snap) }
  return cache.index
}

export function useIndex(): DataIndex {
  return getIndex(useData((s) => s.local))
}

export const useReady = () => useData((s) => s.ready)
export const useProfile = () => useData((s) => s.local.profile)
