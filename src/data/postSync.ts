/**
 * Hält eigene Feed-Beiträge aktuell: Ändert sich ein geteiltes Training
 * (Satz nachgetragen, Lauf korrigiert), wird die Zusammenfassung nachgezogen.
 * Hat ein geteiltes Training keine Sätze mehr, verschwindet der Beitrag.
 */
import { runPostSummary, sameSummary, workoutPostSummary } from '../lib/feed'
import type { Snapshot } from '../lib/types'
import { enqueue, useData } from './store'
import { getIndex } from './useIndex'

let timer: ReturnType<typeof setTimeout> | undefined

function reconcile(local: Snapshot) {
  const posts = Object.values(local.posts ?? {})
  if (!posts.length) return
  const index = getIndex(local)
  for (const post of posts) {
    if (post.workout_id) {
      const w = index.workoutById.get(post.workout_id)
      if (!w) continue // Training gelöscht → Beitrag fällt mit weg (Kaskade)
      if (w.setCount === 0) {
        enqueue({ kind: 'delete', table: 'posts', rowId: post.id })
        continue
      }
      const next = workoutPostSummary(w, index)
      if (!sameSummary(next, post.summary) || post.activity_date !== w.workout.date)
        enqueue({ kind: 'upsert', table: 'posts', row: { ...post, summary: next, activity_date: w.workout.date } })
    } else if (post.run_id) {
      const r = index.running.byId.get(post.run_id)
      if (!r) continue
      const next = runPostSummary(r)
      if (!sameSummary(next, post.summary) || post.activity_date !== r.run.date)
        enqueue({ kind: 'upsert', table: 'posts', row: { ...post, summary: next, activity_date: r.run.date } })
    }
  }
}

let installed = false

export function installPostSync() {
  if (installed) return
  installed = true
  useData.subscribe((s, prev) => {
    if (!s.ready || s.local === prev.local) return
    clearTimeout(timer)
    // kurz warten: beim Eintragen mehrerer Sätze nur einmal nachziehen
    timer = setTimeout(() => reconcile(useData.getState().local), 2500)
  })
}
