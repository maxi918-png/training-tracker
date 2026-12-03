import { motion } from 'motion/react'
import { ArrowUp, Heart, Pencil, Trash2, Trophy, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { ConfirmSheet, Sheet } from '../../components/ui/Sheet'
import { sharePost, unsharePost } from '../../data/actions'
import { addComment, deleteComment, dropPost, loadSocial, toggleLike, useFeed, type PostSocial } from '../../data/feed'
import { timeAgo } from '../../lib/feed'
import { haptic } from '../../lib/haptics'
import { fmtPace } from '../../lib/running'
import { toast } from '../../lib/toast'
import { cn } from '../../lib/cn'
import { Avatar } from './Avatar'
import { likersText } from './PostCard'

/** Beitrag im Detail: alle Übungen, wer es mag, Kommentare */
export function PostSheet({
  postId,
  focusComment,
  myName,
  onClose,
}: {
  postId: string | null
  focusComment?: boolean
  myName: string
  onClose: () => void
}) {
  const post = useFeed((s) => s.posts.find((p) => p.id === postId))
  const [kept, setKept] = useState(post)
  const [social, setSocial] = useState<PostSocial | null>(null)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [editCaption, setEditCaption] = useState<string | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const listEnd = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (post) setKept(post)
  }, [post])

  useEffect(() => {
    if (!postId) return
    setSocial(null)
    setText('')
    setEditCaption(null)
    let alive = true
    void loadSocial(postId).then((s) => alive && setSocial(s))
    if (focusComment) setTimeout(() => inputRef.current?.focus(), 350)
    return () => {
      alive = false
    }
  }, [postId, focusComment])

  const p = post ?? kept
  const s = p?.summary

  const send = async () => {
    if (!p || !text.trim() || sending) return
    setSending(true)
    const ok = await addComment(p.id, text.trim())
    setSending(false)
    if (!ok) return
    haptic()
    setText('')
    setSocial(await loadSocial(p.id))
    setTimeout(() => listEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 50)
  }

  const removeComment = async (id: string) => {
    if (!p) return
    if (await deleteComment(p.id, id)) setSocial(await loadSocial(p.id))
  }

  const saveCaption = () => {
    if (!p || editCaption == null) return
    const ok = sharePost(p.workout_id ? { workoutId: p.workout_id } : { runId: p.run_id! }, editCaption)
    if (!ok) return toast.error('Das Training gibt es auf diesem Gerät nicht mehr.')
    useFeed.setState((st) => ({ posts: st.posts.map((x) => (x.id === p.id ? { ...x, caption: editCaption.trim() || null } : x)) }))
    setEditCaption(null)
    toast.success('Beschreibung gespeichert')
  }

  return (
    <>
      <Sheet
        open={Boolean(postId)}
        onClose={onClose}
        tall
        title={p ? (p.own ? 'Dein Beitrag' : p.author) : 'Beitrag'}
        description={p ? timeAgo(p.created_at) : undefined}
        footer={
          p && (
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                value={text}
                onChange={(e) => setText(e.target.value.slice(0, 500))}
                rows={1}
                placeholder="Kommentieren …"
                aria-label="Kommentar"
                className="max-h-28 min-h-[48px] flex-1 resize-none rounded-[16px] bg-surface-2 px-4 py-3 text-[16px] outline-none focus:ring-2 focus:ring-accent-fg/60"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    void send()
                  }
                }}
              />
              <button
                onClick={() => void send()}
                disabled={!text.trim() || sending}
                aria-label="Kommentar senden"
                className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink transition-opacity disabled:opacity-40"
              >
                <ArrowUp size={22} strokeWidth={2.6} />
              </button>
            </div>
          )
        }
      >
        {p && s && (
          <div className="flex flex-col gap-4 pb-2 pt-1">
            <div className="flex items-center gap-3">
              <Avatar name={p.author} userId={p.user_id} size={44} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[18px] font-bold tracking-tight">{s.title}</p>
                <p className="text-[13px] text-fg-3">{s.type === 'run' ? 'Laufen' : 'Krafttraining'}</p>
              </div>
              <motion.button
                whileTap={{ scale: 0.88 }}
                onClick={() => {
                  haptic(p.liked ? 'light' : 'success')
                  void toggleLike(p.id, myName).then(() => loadSocial(p.id).then(setSocial))
                }}
                aria-label={p.liked ? 'Gefällt mir nicht mehr' : 'Gefällt mir'}
                aria-pressed={p.liked}
                className="flex size-12 items-center justify-center rounded-full bg-surface-2"
              >
                <Heart size={22} className={cn(p.liked && 'fill-[#ff4d6d] text-[#ff4d6d]')} />
              </motion.button>
            </div>

            {s.type === 'workout' ? (
              <ul className="flex flex-col divide-y divide-[var(--line)] rounded-[16px] bg-surface-2 px-4">
                {s.exercises.map((e, i) => (
                  <li key={i} className="flex items-baseline gap-3 py-2.5 text-[15px]">
                    <span className="min-w-0 flex-1 truncate font-semibold">{e.name}</span>
                    <span className="shrink-0 text-fg-2">
                      {e.sets} {e.sets === 1 ? 'Satz' : 'Sätze'} · bester {e.best}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-[16px] bg-surface-2 px-4 py-3 text-[15px] text-fg-2">
                {s.className ? `${s.className} · ` : ''}Pace {fmtPace(s.pace)} /km
                {s.classPace ? ` · bereinigt ${fmtPace(s.classPace)} /km` : ''}
                {s.avg_heart_rate ? ` · Ø ${s.avg_heart_rate} bpm` : ''}
              </p>
            )}
            {s.type === 'workout' &&
              s.prs.map((r, i) => (
                <p key={i} className="-mt-2 flex items-center gap-2 rounded-[12px] bg-gold-soft px-3 py-2 text-[14px]">
                  <Trophy size={15} className="text-gold" />
                  <b>{r.name}</b>
                  <span className="ml-auto text-fg-2">
                    {r.label}: <b className="text-fg">{r.value}</b>
                  </span>
                </p>
              ))}

            {/* Beschreibung */}
            {editCaption != null ? (
              <div className="flex flex-col gap-2">
                <textarea
                  value={editCaption}
                  onChange={(e) => setEditCaption(e.target.value.slice(0, 300))}
                  rows={3}
                  autoFocus
                  placeholder="Wie lief’s? (optional)"
                  className="w-full resize-none rounded-[16px] bg-surface-2 px-4 py-3 text-[16px] outline-none focus:ring-2 focus:ring-accent-fg/60"
                />
                <div className="grid grid-cols-[auto_1fr] gap-2">
                  <Button variant="ghost" onClick={() => setEditCaption(null)}>
                    Abbrechen
                  </Button>
                  <Button onClick={saveCaption}>Speichern</Button>
                </div>
              </div>
            ) : (
              p.caption && <p className="whitespace-pre-wrap break-words text-[16px] leading-snug">{p.caption}</p>
            )}

            {p.own && editCaption == null && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" icon={<Pencil size={16} />} onClick={() => setEditCaption(p.caption ?? '')}>
                  {p.caption ? 'Beschreibung ändern' : 'Beschreibung'}
                </Button>
                <Button size="sm" variant="ghost" icon={<X size={16} />} onClick={() => setConfirmRemove(true)}>
                  Aus dem Feed nehmen
                </Button>
              </div>
            )}

            {/* Likes */}
            {social && social.likes.length > 0 && (
              <div className="flex items-center gap-2">
                <div className="flex -space-x-2">
                  {social.likes.slice(0, 5).map((l) => (
                    <span key={l.user_id} className="rounded-full ring-2 ring-[var(--surface)]">
                      <Avatar name={l.name} userId={l.user_id} size={26} />
                    </span>
                  ))}
                </div>
                <p className="min-w-0 text-[14px] text-fg-2">
                  {likersText({ likers: social.likes.map((l) => l.name).reverse(), like_count: social.likes.length, liked: p.liked })}
                </p>
              </div>
            )}

            {/* Kommentare */}
            <section>
              <h4 className="mb-2 text-[13px] font-semibold uppercase tracking-[0.06em] text-fg-3">
                Kommentare{social ? ` (${social.comments.length})` : ''}
              </h4>
              {!social ? (
                <p className="py-3 text-[14px] text-fg-3">Lädt …</p>
              ) : social.comments.length === 0 ? (
                <p className="py-3 text-[15px] text-fg-2">Noch keine Kommentare – schreib den ersten!</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {social.comments.map((c) => (
                    <li key={c.id} className="flex gap-2.5">
                      <Avatar name={c.name} userId={c.user_id} size={32} />
                      <div className="min-w-0 flex-1 rounded-[16px] bg-surface-2 px-3.5 py-2">
                        <p className="text-[13px]">
                          <b>{c.own ? 'Du' : c.name}</b> <span className="text-fg-3">· {timeAgo(c.created_at)}</span>
                        </p>
                        <p className="whitespace-pre-wrap break-words text-[15px] leading-snug">{c.body}</p>
                      </div>
                      {c.can_delete && (
                        <button
                          onClick={() => void removeComment(c.id)}
                          aria-label="Kommentar löschen"
                          className="flex size-9 shrink-0 items-center justify-center self-center rounded-full text-fg-3 active:bg-surface-2"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <div ref={listEnd} />
            </section>
          </div>
        )}
      </Sheet>

      <ConfirmSheet
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        title="Aus dem Feed nehmen?"
        message="Deine Freunde sehen den Beitrag dann nicht mehr; Likes und Kommentare verschwinden mit. Dein Training selbst bleibt erhalten."
        confirmLabel="Aus dem Feed nehmen"
        destructive
        onConfirm={() => {
          if (!p) return
          unsharePost(p.id)
          dropPost(p.id)
          onClose()
          toast.info('Beitrag entfernt')
        }}
      />
    </>
  )
}
