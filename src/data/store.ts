/**
 * Lokale Datenhaltung mit Offline-Warteschlange
 * --------------------------------------------
 * - `server`: letzter bekannter Stand der Datenbank (im Gerät zwischengespeichert)
 * - `outbox`: Änderungen, die noch nicht beim Server angekommen sind
 * - `local`:  server + outbox = das, was die App anzeigt
 *
 * Jede Änderung landet sofort in `local` (die Oberfläche reagiert ohne Wartezeit)
 * und wird dann der Reihe nach an Supabase geschickt. Weil alle IDs in der App
 * erzeugt werden und wir per Upsert schreiben, schadet ein erneutes Senden nach
 * einem Verbindungsabbruch nicht.
 */
import { create } from 'zustand'
import { createStore as createIdbStore, del as idbDel, get as idbGet, set as idbSet } from 'idb-keyval'
import type { PostgrestError } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { uuid } from '../lib/uuid'
import { toast } from '../lib/toast'
import { emptySnapshot } from '../lib/types'
import type { Exercise, NewOp, Op, Post, Profile, Run, Snapshot, TableName, Workout, WorkoutSet } from '../lib/types'

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error'

interface DataState {
  userId: string | null
  /** true, sobald Daten (aus dem Cache oder vom Server) vorliegen */
  ready: boolean
  /** Erstes Laden ohne Cache ist fehlgeschlagen */
  loadError: string | null
  server: Snapshot
  local: Snapshot
  outbox: Op[]
  status: SyncStatus
  fetchedAt: number | null
}

const initialState = (): DataState => ({
  userId: null,
  ready: false,
  loadError: null,
  server: emptySnapshot(),
  local: emptySnapshot(),
  outbox: [],
  status: 'idle',
  fetchedAt: null,
})

export const useData = create<DataState>(initialState)

const get = useData.getState
const set = useData.setState

/* ------------------------------------------------------------------ */
/*  Änderungen auf einen Stand anwenden                                */
/* ------------------------------------------------------------------ */

function without<T>(rec: Record<string, T>, id: string): Record<string, T> {
  if (!(id in rec)) return rec
  const next = { ...rec }
  delete next[id]
  return next
}

function withoutPostsOf(posts: Record<string, Post>, key: 'workout_id' | 'run_id', id: string): Record<string, Post> {
  if (!Object.values(posts).some((p) => p[key] === id)) return posts
  const next: Record<string, Post> = {}
  for (const [pid, p] of Object.entries(posts)) if (p[key] !== id) next[pid] = p
  return next
}

export function applyOp(s: Snapshot, op: Op): Snapshot {
  if (op.kind === 'upsert') {
    if (op.table === 'exercises') return { ...s, exercises: { ...s.exercises, [op.row.id]: op.row } }
    if (op.table === 'workouts') return { ...s, workouts: { ...s.workouts, [op.row.id]: op.row } }
    if (op.table === 'runs') return { ...s, runs: { ...s.runs, [op.row.id]: op.row } }
    if (op.table === 'posts') return { ...s, posts: { ...s.posts, [op.row.id]: op.row } }
    return { ...s, sets: { ...s.sets, [op.row.id]: op.row } }
  }
  if (op.kind === 'delete') {
    if (op.table === 'exercises') return { ...s, exercises: without(s.exercises, op.rowId) }
    if (op.table === 'workout_sets') return { ...s, sets: without(s.sets, op.rowId) }
    if (op.table === 'posts') return { ...s, posts: without(s.posts, op.rowId) }
    if (op.table === 'runs') return { ...s, runs: without(s.runs, op.rowId), posts: withoutPostsOf(s.posts, 'run_id', op.rowId) }
    // Training löschen entfernt (wie ON DELETE CASCADE) auch seine Sätze und den Feed-Beitrag
    const sets: Record<string, WorkoutSet> = {}
    for (const [id, st] of Object.entries(s.sets)) if (st.workout_id !== op.rowId) sets[id] = st
    return { ...s, workouts: without(s.workouts, op.rowId), sets, posts: withoutPostsOf(s.posts, 'workout_id', op.rowId) }
  }
  return s.profile ? { ...s, profile: { ...s.profile, ...op.patch } } : s
}

export const replay = (base: Snapshot, ops: Op[]) => ops.reduce(applyOp, withDefaults(base))

/** Zwischenspeicher älterer App-Versionen kennen manche Bereiche (z. B. Läufe) noch nicht */
export function withDefaults(snap: Snapshot): Snapshot {
  return snap.runs && snap.posts ? snap : { ...emptySnapshot(), ...snap, runs: snap.runs ?? {}, posts: snap.posts ?? {} }
}

/* ------------------------------------------------------------------ */
/*  Persistenz im Gerät                                                */
/* ------------------------------------------------------------------ */

const idb = (() => {
  try {
    return createIdbStore('satzbuch', 'kv')
  } catch {
    return undefined
  }
})()
const serverKey = (uid: string) => `server:${uid}`
const outboxKey = (uid: string) => `satzbuch-outbox:${uid}`

interface CachedServer {
  v: 1
  server: Snapshot
  fetchedAt: number | null
}

let serverSaveTimer: ReturnType<typeof setTimeout> | undefined

function saveServerSoon() {
  clearTimeout(serverSaveTimer)
  serverSaveTimer = setTimeout(() => {
    const { userId, server, fetchedAt } = get()
    if (!userId || !idb) return
    idbSet(serverKey(userId), { v: 1, server, fetchedAt } satisfies CachedServer, idb).catch(() => {})
  }, 400)
}

/** Die Warteschlange wird synchron gespeichert, damit nichts verloren geht, wenn iOS die App beendet. */
function saveOutbox() {
  const { userId, outbox } = get()
  if (!userId) return
  try {
    localStorage.setItem(outboxKey(userId), JSON.stringify(outbox))
  } catch {
    /* Speicher voll oder privat – Daten bleiben bis zum Neustart im Arbeitsspeicher */
  }
}

function loadOutbox(uid: string): Op[] {
  try {
    const raw = localStorage.getItem(outboxKey(uid))
    const parsed = raw ? (JSON.parse(raw) as Op[]) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/* ------------------------------------------------------------------ */
/*  Sitzung                                                            */
/* ------------------------------------------------------------------ */

export async function startSession(userId: string) {
  if (get().userId === userId) return
  set({ ...initialState(), userId })
  const outbox = loadOutbox(userId)
  let cached: CachedServer | undefined
  try {
    cached = idb ? await idbGet<CachedServer>(serverKey(userId), idb) : undefined
  } catch {
    cached = undefined
  }
  if (get().userId !== userId) return
  if (cached?.v === 1) {
    const server = withDefaults(cached.server)
    set({
      server,
      local: replay(server, outbox),
      outbox,
      ready: true,
      fetchedAt: cached.fetchedAt,
    })
  } else {
    set({ outbox, local: replay(emptySnapshot(), outbox) })
  }
  void syncNow()
}

/** Beim Abmelden: Zustand leeren und auf Wunsch die Gerätedaten löschen */
export function endSession(wipe: boolean) {
  const uid = get().userId
  clearTimeout(serverSaveTimer)
  clearTimeout(retryTimer)
  set(initialState())
  if (wipe && uid) {
    try {
      localStorage.removeItem(outboxKey(uid))
    } catch {
      /* egal */
    }
    if (idb) idbDel(serverKey(uid), idb).catch(() => {})
  }
}

/* ------------------------------------------------------------------ */
/*  Änderungen einreihen                                               */
/* ------------------------------------------------------------------ */

let inflight: Op | null = null

const sameRow = (o: Op, table: TableName, id: string) =>
  o.kind === 'upsert' && o.table === table && o.row.id === id

export function enqueue(input: NewOp) {
  const op = { ...input, opId: uuid() } as Op
  set((s) => {
    let outbox = [...s.outbox]
    let push = true
    const pending = (o: Op) => o.opId !== inflight?.opId

    if (op.kind === 'upsert') {
      // Mehrere Änderungen am selben Datensatz zusammenfassen
      const i = outbox.findIndex((o) => pending(o) && sameRow(o, op.table, op.row.id))
      if (i >= 0) {
        outbox[i] = { ...op, opId: outbox[i].opId }
        push = false
      }
    } else if (op.kind === 'profile') {
      const i = outbox.findIndex((o) => pending(o) && o.kind === 'profile')
      const prev = outbox[i]
      if (prev && prev.kind === 'profile') {
        outbox[i] = { ...prev, patch: { ...prev.patch, ...op.patch } }
        push = false
      }
    } else {
      const touches = (o: Op) =>
        sameRow(o, op.table, op.rowId) ||
        (op.table === 'workouts' && o.kind === 'upsert' && o.table === 'workout_sets' && o.row.workout_id === op.rowId) ||
        (op.table === 'workouts' && o.kind === 'upsert' && o.table === 'posts' && o.row.workout_id === op.rowId) ||
        (op.table === 'runs' && o.kind === 'upsert' && o.table === 'posts' && o.row.run_id === op.rowId)
      outbox = outbox.filter((o) => !pending(o) || !touches(o))
      const onServer =
        op.table === 'workouts'
          ? op.rowId in s.server.workouts
          : op.table === 'workout_sets'
            ? op.rowId in s.server.sets
            : op.table === 'runs'
              ? op.rowId in s.server.runs
              : op.table === 'posts'
                ? op.rowId in s.server.posts
                : op.rowId in s.server.exercises
      // Wurde der Datensatz nie hochgeladen, reicht es, ihn lokal zu verwerfen
      if (!onServer && !(inflight && touches(inflight))) push = false
    }
    if (push) outbox.push(op)
    return { outbox, local: applyOp(s.local, op) }
  })
  saveOutbox()
  queueMicrotask(() => void flush())
}

/* ------------------------------------------------------------------ */
/*  Synchronisieren                                                    */
/* ------------------------------------------------------------------ */

type SendResult = 'ok' | 'retry' | { fatal: string }

let flushing = false
let retryTimer: ReturnType<typeof setTimeout> | undefined
let retryDelay = 2000
let confirmedCount = 0

function humanize(error: PostgrestError): string {
  switch (error.code) {
    case '23505':
      return 'Diesen Namen gibt es schon.'
    case '23503':
      return 'Ein verknüpfter Eintrag fehlt oder wird noch verwendet.'
    case '23514':
    case '22P02':
    case '22003':
      return 'Ein Wert ist ungültig.'
    case '42501':
      return 'Keine Berechtigung für diese Änderung.'
    default:
      return error.message || 'Unbekannter Fehler.'
  }
}

function classify(error: PostgrestError, status: number): SendResult {
  if (!status || status === 401 || status === 408 || status === 429 || status >= 500 || !error.code) return 'retry'
  return { fatal: humanize(error) }
}

async function send(op: Op, uid: string): Promise<SendResult> {
  try {
    const res =
      op.kind === 'upsert'
        ? await supabase.from(op.table).upsert(op.row as never, { onConflict: 'id' })
        : op.kind === 'delete'
          ? await supabase.from(op.table).delete().eq('id', op.rowId)
          : await supabase.from('profiles').update(op.patch as never).eq('id', uid)
    return res.error ? classify(res.error, res.status) : 'ok'
  } catch {
    return 'retry'
  }
}

export async function flush(): Promise<void> {
  const uid = get().userId
  if (!uid || flushing) return
  flushing = true
  clearTimeout(retryTimer)
  try {
    for (;;) {
      const s = get()
      if (s.userId !== uid) return
      const op = s.outbox[0]
      if (!op) {
        if (s.status !== 'idle') set({ status: 'idle' })
        return
      }
      inflight = op
      if (s.status !== 'syncing') set({ status: 'syncing' })
      const result = await send(op, uid)
      inflight = null
      if (get().userId !== uid) return

      if (result === 'ok') {
        confirmedCount++
        retryDelay = 2000
        set((st) => ({ outbox: st.outbox.filter((o) => o.opId !== op.opId), server: applyOp(st.server, op) }))
        saveOutbox()
        saveServerSoon()
      } else if (result === 'retry') {
        set({ status: 'offline' })
        retryTimer = setTimeout(() => void flush(), retryDelay)
        retryDelay = Math.min(retryDelay * 2, 60_000)
        return
      } else {
        // Der Server lehnt die Änderung dauerhaft ab → verwerfen, damit der Rest weiterläuft
        set((st) => {
          const outbox = st.outbox.filter((o) => o.opId !== op.opId)
          return { outbox, local: replay(st.server, outbox), status: 'error' }
        })
        saveOutbox()
        toast.error('Änderung nicht gespeichert', result.fatal)
      }
    }
  } finally {
    flushing = false
    inflight = null
  }
}

type FetchResult<T> = { ok: true; data: T[] } | { ok: false; error: PostgrestError; status: number }

async function fetchAll<T>(table: string, columns: string, ownerId?: string): Promise<FetchResult<T>> {
  const pageSize = 1000
  const rows: T[] = []
  for (let from = 0; ; from += pageSize) {
    let query = supabase.from(table).select(columns)
    if (ownerId) query = query.eq('user_id', ownerId)
    const { data, error, status } = await query.order('id').range(from, from + pageSize - 1)
    if (error) return { ok: false, error, status }
    rows.push(...((data ?? []) as T[]))
    if (!data || data.length < pageSize) return { ok: true, data: rows }
  }
}

/** Zahlen aus Postgres (numeric) kommen je nach Treiber als Text – vereinheitlichen */
function normalizeProfile(p: Profile | null): Profile | null {
  if (!p) return null
  return {
    ...p,
    rest_seconds: p.rest_seconds == null ? undefined : Number(p.rest_seconds),
    body_weight_kg: p.body_weight_kg == null ? null : Number(p.body_weight_kg),
    hidden_exercise_ids: Array.isArray(p.hidden_exercise_ids) ? p.hidden_exercise_ids : [],
  }
}

const byId = <T extends { id: string }>(rows: T[]) => {
  const rec: Record<string, T> = {}
  for (const r of rows) rec[r.id] = r
  return rec
}

let refreshing = false

/** Lädt den kompletten eigenen Datenbestand neu (seitenweise). */
export async function refresh(): Promise<void> {
  const uid = get().userId
  if (!uid || refreshing) return
  refreshing = true
  const confirmedBefore = confirmedCount
  try {
    const [profile, exercises, workouts, sets, runs, posts] = await Promise.all([
      supabase
        .from('profiles')
        .select('id,display_name,weekly_goal,created_at,rest_seconds,body_weight_kg,hidden_exercise_ids,share_mode,notify_social')
        .eq('id', uid)
        .maybeSingle(),
      fetchAll<Exercise>('exercises', 'id,name,muscle_group,is_bodyweight,owner_id,created_at'),
      fetchAll<Workout>('workouts', 'id,user_id,date,notes,started_at,finished_at,created_at'),
      fetchAll<WorkoutSet>(
        'workout_sets',
        'id,workout_id,user_id,exercise_id,set_number,weight_kg,reps,rpe,created_at',
      ),
      fetchAll<Run>(
        'runs',
        'id,user_id,date,distance_m,duration_s,elevation_gain_m,avg_heart_rate,rpe,kind,notes,created_at',
      ),
      // nur die eigenen Beiträge – die der Freunde lädt der Feed online
      fetchAll<Post>('posts', 'id,user_id,workout_id,run_id,activity_date,summary,caption,created_at', uid),
    ])
    if (get().userId !== uid) return

    const failed = [
      profile.error ? { error: profile.error, status: profile.status } : null,
      exercises.ok ? null : exercises,
      workouts.ok ? null : workouts,
      sets.ok ? null : sets,
      runs.ok ? null : runs,
      posts.ok ? null : posts,
    ].find(Boolean)

    if (failed || !exercises.ok || !workouts.ok || !sets.ok || !runs.ok || !posts.ok) {
      const retry = failed ? classify(failed.error, failed.status) === 'retry' : true
      set((s) => ({
        status: retry ? 'offline' : 'error',
        loadError: s.ready ? null : retry ? 'offline' : (failed?.error.message ?? 'Fehler'),
      }))
      return
    }

    // Während des Ladens wurden Änderungen bestätigt → Ergebnis evtl. veraltet, später neu laden
    if (confirmedCount !== confirmedBefore) {
      setTimeout(() => void syncNow(), 800)
      return
    }

    const server: Snapshot = {
      profile: normalizeProfile(profile.data as Profile | null),
      exercises: byId(exercises.data),
      workouts: byId(workouts.data),
      sets: byId(
        sets.data.map((r) => ({
          ...r,
          weight_kg: Number(r.weight_kg),
          reps: Number(r.reps),
          rpe: r.rpe == null ? null : Number(r.rpe),
        })),
      ),
      runs: byId(
        runs.data.map((r) => ({
          ...r,
          distance_m: Number(r.distance_m),
          duration_s: Number(r.duration_s),
          elevation_gain_m: r.elevation_gain_m == null ? null : Number(r.elevation_gain_m),
          avg_heart_rate: r.avg_heart_rate == null ? null : Number(r.avg_heart_rate),
          rpe: r.rpe == null ? null : Number(r.rpe),
        })),
      ),
      posts: byId(posts.data),
    }
    set((s) => ({
      server,
      local: replay(server, s.outbox),
      ready: true,
      loadError: null,
      fetchedAt: Date.now(),
      status: s.outbox.length ? s.status : 'idle',
    }))
    saveServerSoon()
  } catch {
    set((s) => ({ status: 'offline', loadError: s.ready ? null : 'offline' }))
  } finally {
    refreshing = false
  }
}

/** Erst ausstehende Änderungen senden, dann frisch laden */
export async function syncNow(): Promise<void> {
  await flush()
  if (get().outbox.length === 0) await refresh()
}

let listenersInstalled = false

export function installSyncListeners() {
  if (listenersInstalled) return
  listenersInstalled = true
  window.addEventListener('online', () => void syncNow())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    const f = get().fetchedAt
    if (!f || Date.now() - f > 30_000) void syncNow()
    else void flush()
  })
  setInterval(() => {
    if (get().outbox.length && !flushing) void flush()
  }, 20_000)
}

export const currentUserId = () => get().userId
