/**
 * Feed-Daten (online): Beiträge von dir und deinen Freunden, Freundesliste,
 * Aktivität (Likes, Kommentare, neue Freunde). Eigene Beiträge entstehen über
 * die Offline-Warteschlange (actions.sharePost), alles andere läuft direkt.
 */
import { create } from 'zustand'
import { supabase } from '../lib/supabase'
import { toast } from '../lib/toast'
import type { PostSummary } from '../lib/types'

export interface FeedPost {
  id: string
  user_id: string
  author: string
  workout_id: string | null
  run_id: string | null
  activity_date: string
  summary: PostSummary
  caption: string | null
  created_at: string
  like_count: number
  comment_count: number
  liked: boolean
  own: boolean
  likers: string[]
}

export interface Friend {
  user_id: string
  display_name: string
  since: string | null
  is_self: boolean
  week_count: number
  weekly_goal: number
  last_activity: string | null
}

export interface ActivityItem {
  kind: 'like' | 'comment' | 'friend'
  actor_id: string
  actor: string
  post_id: string | null
  post_title: string | null
  body: string | null
  created_at: string
}

export interface PostComment {
  id: string
  user_id: string
  name: string
  body: string
  created_at: string
  own: boolean
  can_delete: boolean
}

export interface PostSocial {
  likes: { user_id: string; name: string }[]
  comments: PostComment[]
}

interface FeedState {
  posts: FeedPost[]
  loading: boolean
  error: boolean
  hasMore: boolean
  friends: Friend[] | null
  activity: ActivityItem[] | null
  /** Zeitpunkt der zuletzt angesehenen Aktivität (pro Gerät) */
  seenAt: string
}

const PAGE = 20
const seenKey = (uid: string) => `satzbuch-activity-seen:${uid}`

export const useFeed = create<FeedState>(() => ({
  posts: [],
  loading: false,
  error: false,
  hasMore: true,
  friends: null,
  activity: null,
  seenAt: '',
}))

const set = useFeed.setState
const get = useFeed.getState

function readSeen(uid: string): string {
  try {
    return localStorage.getItem(seenKey(uid)) ?? ''
  } catch {
    return ''
  }
}

/** Beim Abmelden alles vergessen */
export function resetFeed() {
  set({ posts: [], loading: false, error: false, hasMore: true, friends: null, activity: null, seenAt: '' })
}

let loadSeq = 0

export async function loadFeed() {
  const seq = ++loadSeq
  set({ loading: true, error: false })
  const { data, error } = await supabase.rpc('get_feed', { p_before: null, p_limit: PAGE })
  if (seq !== loadSeq) return
  if (error) return set({ loading: false, error: true })
  const posts = (data ?? []) as FeedPost[]
  set({ posts, loading: false, hasMore: posts.length === PAGE })
}

export async function loadMore() {
  const { posts, loading, hasMore } = get()
  if (loading || !hasMore || !posts.length) return
  set({ loading: true })
  const { data, error } = await supabase.rpc('get_feed', { p_before: posts[posts.length - 1].created_at, p_limit: PAGE })
  if (error) return set({ loading: false })
  const more = (data ?? []) as FeedPost[]
  const seen = new Set(posts.map((p) => p.id))
  set({ posts: [...posts, ...more.filter((p) => !seen.has(p.id))], loading: false, hasMore: more.length === PAGE })
}

/** Einen Beitrag neu laden (z. B. nach einem Kommentar oder aus einer Mitteilung) */
export async function loadPost(postId: string): Promise<FeedPost | null> {
  const { data } = await supabase.rpc('get_feed', { p_before: null, p_limit: 1, p_post: postId })
  const post = ((data ?? []) as FeedPost[])[0] ?? null
  if (post) set((s) => ({ posts: s.posts.some((p) => p.id === post.id) ? s.posts.map((p) => (p.id === post.id ? post : p)) : s.posts }))
  return post
}

export async function loadFriends() {
  const { data, error } = await supabase.rpc('get_friends')
  if (!error) set({ friends: (data ?? []) as Friend[] })
}

export async function loadActivity(uid: string) {
  const { data, error } = await supabase.rpc('get_activity', { p_limit: 40 })
  if (!error) set({ activity: (data ?? []) as ActivityItem[], seenAt: readSeen(uid) })
}

export function markActivitySeen(uid: string) {
  const latest = get().activity?.[0]?.created_at
  if (!latest) return
  try {
    localStorage.setItem(seenKey(uid), latest)
  } catch {
    /* egal */
  }
  set({ seenAt: latest })
}

export const unreadCount = (s: FeedState) => (s.activity ?? []).filter((a) => a.created_at > s.seenAt).length

/** Like setzen/entfernen – sofort sichtbar, bei Fehler zurück */
export async function toggleLike(postId: string, myName: string) {
  const post = get().posts.find((p) => p.id === postId)
  if (!post) return
  const liked = !post.liked
  const patch = (p: FeedPost): FeedPost =>
    p.id !== postId
      ? p
      : {
          ...p,
          liked,
          like_count: Math.max(0, p.like_count + (liked ? 1 : -1)),
          likers: liked ? [myName, ...p.likers.filter((n) => n !== myName)].slice(0, 3) : p.likers.filter((n) => n !== myName),
        }
  set((s) => ({ posts: s.posts.map(patch) }))
  const { data, error } = await supabase.rpc('set_like', { p_post: postId, p_liked: liked })
  if (error) {
    set((s) => ({ posts: s.posts.map((p) => (p.id === postId ? post : p)) }))
    toast.error('Like hat nicht geklappt', 'Bist du online?')
    return
  }
  set((s) => ({ posts: s.posts.map((p) => (p.id === postId ? { ...p, like_count: Number(data) } : p)) }))
}

export async function loadSocial(postId: string): Promise<PostSocial | null> {
  const { data, error } = await supabase.rpc('get_post_social', { p_post: postId })
  if (error || !data) return null
  return data as PostSocial
}

export async function addComment(postId: string, body: string): Promise<boolean> {
  const { error } = await supabase.rpc('add_comment', { p_post: postId, p_body: body })
  if (error) {
    toast.error('Kommentar nicht gesendet', 'Bist du online?')
    return false
  }
  set((s) => ({ posts: s.posts.map((p) => (p.id === postId ? { ...p, comment_count: p.comment_count + 1 } : p)) }))
  return true
}

export async function deleteComment(postId: string, commentId: string): Promise<boolean> {
  const { error } = await supabase.rpc('delete_comment', { p_comment: commentId })
  if (error) {
    toast.error('Löschen hat nicht geklappt')
    return false
  }
  set((s) => ({ posts: s.posts.map((p) => (p.id === postId ? { ...p, comment_count: Math.max(0, p.comment_count - 1) } : p)) }))
  return true
}

/** Eigenen Beitrag sofort aus der Liste nehmen (das Löschen läuft über die Warteschlange) */
export function dropPost(postId: string) {
  set((s) => ({ posts: s.posts.filter((p) => p.id !== postId) }))
}

/* ---------- Freunde ---------- */

export async function myFriendCode(): Promise<string | null> {
  const { data, error } = await supabase.rpc('my_friend_code')
  return error ? null : (data as string)
}

export async function regenerateFriendCode(): Promise<string | null> {
  const { data, error } = await supabase.rpc('regenerate_friend_code')
  return error ? null : (data as string)
}

export async function previewFriendCode(code: string) {
  const { data, error } = await supabase.rpc('preview_friend_code', { p_code: code })
  if (error) return { error: true as const }
  const row = ((data ?? []) as { user_id: string; display_name: string; own: boolean; already_friends: boolean }[])[0]
  return { error: false as const, row: row ?? null }
}

export async function redeemFriendCode(code: string): Promise<{ ok: true; name: string } | { ok: false; message: string }> {
  const { data, error } = await supabase.rpc('redeem_friend_code', { p_code: code })
  if (error) {
    const message = error.message.includes('eigener')
      ? 'Das ist dein eigener Code.'
      : error.message.includes('gibt es nicht')
        ? 'Diesen Code gibt es nicht. Tippfehler?'
        : 'Hat nicht geklappt. Bist du online?'
    return { ok: false, message }
  }
  const row = ((data ?? []) as { user_id: string; display_name: string }[])[0]
  void loadFriends()
  void loadFeed()
  return { ok: true, name: row?.display_name ?? 'Dein Freund' }
}

export async function removeFriend(userId: string): Promise<boolean> {
  const { error } = await supabase.rpc('remove_friend', { p_user: userId })
  if (error) {
    toast.error('Hat nicht geklappt', 'Bist du online?')
    return false
  }
  set((s) => ({
    friends: s.friends?.filter((f) => f.user_id !== userId) ?? null,
    posts: s.posts.filter((p) => p.user_id !== userId),
  }))
  return true
}
