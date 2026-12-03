import { motion } from 'motion/react'
import { Bell, Dumbbell, Heart, MessageCircle, Plus, RefreshCw, Share2, UserPlus, Users } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Page } from '../../components/layout/Page'
import { Button, IconButton } from '../../components/ui/Button'
import { CardSkeleton, EmptyState } from '../../components/ui/Feedback'
import { Sheet } from '../../components/ui/Sheet'
import { updateProfile } from '../../data/actions'
import {
  loadActivity,
  loadFeed,
  loadFriends,
  loadMore,
  loadPost,
  markActivitySeen,
  unreadCount,
  useFeed,
  type ActivityItem,
  type FeedPost,
} from '../../data/feed'
import { useData } from '../../data/store'
import { useProfile } from '../../data/useIndex'
import { useAuth } from '../../lib/auth'
import { timeAgo } from '../../lib/feed'
import { haptic } from '../../lib/haptics'
import { cn } from '../../lib/cn'
import { Avatar } from './Avatar'
import { PostCard } from './PostCard'
import { PostSheet } from './PostSheet'
import { InviteSheet } from './FriendsPage'

export default function FeedPage() {
  const uid = useAuth((s) => s.session?.user.id)
  const profile = useProfile()
  const { posts, loading, error, hasMore, friends, activity } = useFeed()
  const unread = useFeed(unreadCount)
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState<{ id: string; comment?: boolean } | null>(null)
  const [activityOpen, setActivityOpen] = useState(false)
  const [invite, setInvite] = useState(false)
  // eigene Beiträge (Offline-Warteschlange) → Feed kurz danach neu laden
  const ownKey = useData((s) => Object.values(s.local.posts ?? {}).map((p) => `${p.id}:${p.caption ?? ''}`).join('|'))
  const outbox = useData((s) => s.outbox.length)

  const myName = profile?.display_name ?? 'Du'
  const others = (friends ?? []).filter((f) => !f.is_self)

  useEffect(() => {
    void loadFeed()
    void loadFriends()
    if (uid) void loadActivity(uid)
  }, [uid])

  useEffect(() => {
    if (outbox > 0) return
    const t = setTimeout(() => void loadFeed(), 600)
    return () => clearTimeout(t)
  }, [ownKey, outbox])

  // Aus einer Mitteilung: #/feed?beitrag=…
  const deepLink = params.get('beitrag')
  useEffect(() => {
    if (!deepLink) return
    void loadPost(deepLink).then((p) => {
      if (p) {
        useFeed.setState((s) => ({ posts: s.posts.some((x) => x.id === p.id) ? s.posts : [p, ...s.posts] }))
        setOpen({ id: p.id })
      }
    })
    setParams({}, { replace: true })
  }, [deepLink, setParams])

  const openPost = (p: FeedPost, comment?: boolean) => setOpen({ id: p.id, comment })

  return (
    <Page
      title="Feed"
      actions={
        <>
          <IconButton
            label={unread ? `Aktivität, ${unread} neu` : 'Aktivität'}
            onClick={() => {
              setActivityOpen(true)
              if (uid) void loadActivity(uid)
            }}
          >
            <span className="relative">
              <Bell size={22} />
              {unread > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#ff4d6d] px-1 text-[11px] font-bold text-white">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </span>
          </IconButton>
          <IconButton label="Freunde" onClick={() => navigate('/feed/freunde')}>
            <Users size={22} />
          </IconButton>
        </>
      }
    >
      {profile && profile.share_mode == null && <ShareChoice />}

      {friends == null ? null : others.length === 0 ? (
        <InviteHero onInvite={() => setInvite(true)} onCode={() => navigate('/feed/freunde', { state: { code: true } })} />
      ) : (
        <FriendsStrip onInvite={() => setInvite(true)} />
      )}

      <div className="mt-4 flex flex-col gap-3">
        {loading && posts.length === 0 ? (
          <>
            <CardSkeleton lines={4} />
            <CardSkeleton lines={4} />
          </>
        ) : error && posts.length === 0 ? (
          <EmptyState
            icon={<RefreshCw size={28} />}
            title="Feed nicht erreichbar"
            text="Der Feed braucht eine Internetverbindung."
            action={
              <Button full onClick={() => void loadFeed()}>
                Erneut versuchen
              </Button>
            }
          />
        ) : posts.length === 0 ? (
          others.length > 0 && (
            <EmptyState
              icon={<Dumbbell size={28} />}
              title="Noch keine Beiträge"
              text="Sobald du oder deine Freunde ein Training teilen, erscheint es hier."
            />
          )
        ) : (
          posts.map((p) => <PostCard key={p.id} post={p} myName={myName} onOpen={openPost} />)
        )}
        {posts.length > 0 && hasMore && (
          <Button variant="secondary" full disabled={loading} onClick={() => void loadMore()}>
            {loading ? 'Lädt …' : 'Ältere Beiträge laden'}
          </Button>
        )}
      </div>

      <PostSheet postId={open?.id ?? null} focusComment={open?.comment} myName={myName} onClose={() => setOpen(null)} />
      <ActivitySheet
        open={activityOpen}
        items={activity}
        onClose={() => {
          setActivityOpen(false)
          if (uid) markActivitySeen(uid)
        }}
        onOpenPost={(id) => {
          setActivityOpen(false)
          if (uid) markActivitySeen(uid)
          void loadPost(id).then((p) => {
            if (!p) return
            useFeed.setState((s) => ({ posts: s.posts.some((x) => x.id === p.id) ? s.posts : [p, ...s.posts] }))
            setOpen({ id: p.id })
          })
        }}
      />
      <InviteSheet open={invite} onClose={() => setInvite(false)} />
    </Page>
  )
}

/* ------------------------------------------------------------------ */

function ShareChoice() {
  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card mt-2 p-5">
      <span className="flex size-11 items-center justify-center rounded-full bg-accent-soft text-accent-fg">
        <Share2 size={21} />
      </span>
      <h2 className="mt-3 text-[19px] font-bold tracking-tight">Trainings mit Freunden teilen?</h2>
      <p className="mt-1 text-[15px] leading-snug text-fg-2">
        Freunde sehen eine Zusammenfassung – Titel, Dauer, Highlights. Deine kompletten Daten bleiben privat. Ändern kannst du
        das jederzeit im Profil.
      </p>
      <div className="mt-4 grid gap-2">
        <Button
          full
          onClick={() => {
            haptic('success')
            updateProfile({ share_mode: 'auto' })
          }}
        >
          Automatisch teilen
        </Button>
        <Button variant="secondary" full onClick={() => updateProfile({ share_mode: 'manual' })}>
          Nur wenn ich es auswähle
        </Button>
      </div>
    </motion.section>
  )
}

function InviteHero({ onInvite, onCode }: { onInvite: () => void; onCode: () => void }) {
  return (
    <motion.section
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      className="relative mt-3 overflow-hidden rounded-[28px] bg-[#0f1206] p-6 text-white shadow-float ring-1 ring-white/5"
    >
      <div aria-hidden className="absolute -right-16 -top-20 size-64 rounded-full bg-accent/30 blur-[70px]" />
      <div className="relative flex -space-x-3">
        {['Anna', 'Tom', 'Lea'].map((n, i) => (
          <span key={n} className="rounded-full ring-[3px] ring-[#0f1206]">
            <Avatar name={n} userId={`demo-${i}`} size={44} />
          </span>
        ))}
      </div>
      <h2 className="relative mt-4 text-[26px] font-bold leading-tight tracking-tight">Gemeinsam trainiert es sich besser.</h2>
      <p className="relative mt-2 text-[15px] text-white/65">
        Lade Freunde ein, seht eure Trainings, feuert euch mit Likes und Kommentaren an.
      </p>
      <motion.button
        whileTap={{ scale: 0.97 }}
        onClick={onInvite}
        className="relative mt-5 flex h-14 w-full items-center justify-center gap-2.5 rounded-[18px] bg-accent text-[17px] font-bold text-accent-ink"
      >
        <UserPlus size={21} /> Freunde einladen
      </motion.button>
      <button onClick={onCode} className="relative mt-2 h-11 w-full text-[15px] font-semibold text-white/75">
        Ich habe einen Code
      </button>
    </motion.section>
  )
}

function FriendsStrip({ onInvite }: { onInvite: () => void }) {
  const friends = useFeed((s) => s.friends) ?? []
  const navigate = useNavigate()
  return (
    <section className="mt-2">
      <h2 className="mb-2 px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-fg-3">Diese Woche</h2>
      <div className="no-scrollbar -mx-5 flex gap-3 overflow-x-auto px-5 pb-1">
        {friends.map((f) => (
          <button key={f.user_id} onClick={() => navigate('/feed/freunde')} className="flex w-[64px] shrink-0 flex-col items-center gap-1">
            <Avatar name={f.display_name} userId={f.user_id} size={60} ring={f.weekly_goal ? f.week_count / f.weekly_goal : 0} />
            <span className="w-full truncate text-center text-[12px] font-semibold">{f.is_self ? 'Du' : f.display_name.split(' ')[0]}</span>
            <span className={cn('font-display -mt-1 text-[12px]', f.week_count >= f.weekly_goal ? 'text-accent-fg' : 'text-fg-3')}>
              {f.week_count}/{f.weekly_goal}
            </span>
          </button>
        ))}
        <button onClick={onInvite} className="flex w-[64px] shrink-0 flex-col items-center gap-1" aria-label="Freunde einladen">
          <span className="flex size-[60px] items-center justify-center rounded-full border-2 border-dashed border-line-strong text-fg-3">
            <Plus size={24} />
          </span>
          <span className="text-[12px] font-semibold text-fg-3">Einladen</span>
        </button>
      </div>
    </section>
  )
}

function ActivitySheet({
  open,
  items,
  onClose,
  onOpenPost,
}: {
  open: boolean
  items: ActivityItem[] | null
  onClose: () => void
  onOpenPost: (postId: string) => void
}) {
  const seenAt = useFeed((s) => s.seenAt)
  const list = useMemo(() => items ?? [], [items])
  return (
    <Sheet open={open} onClose={onClose} title="Aktivität" tall>
      {list.length === 0 ? (
        <p className="py-10 text-center text-[15px] text-fg-2">Noch nichts passiert – Likes, Kommentare und neue Freunde erscheinen hier.</p>
      ) : (
        <ul className="flex flex-col pb-2">
          {list.map((a, i) => (
            <li key={`${a.kind}-${a.actor_id}-${a.created_at}-${i}`}>
              <button
                disabled={!a.post_id}
                onClick={() => a.post_id && onOpenPost(a.post_id)}
                className="flex w-full items-center gap-3 rounded-[16px] px-2 py-2.5 text-left active:bg-surface-2"
              >
                <span className="relative">
                  <Avatar name={a.actor} userId={a.actor_id} size={42} />
                  <span
                    className={cn(
                      'absolute -bottom-0.5 -right-0.5 flex size-5 items-center justify-center rounded-full ring-2 ring-[var(--surface)]',
                      a.kind === 'like' ? 'bg-[#ff4d6d] text-white' : a.kind === 'comment' ? 'bg-accent text-accent-ink' : 'bg-fg text-bg',
                    )}
                  >
                    {a.kind === 'like' ? <Heart size={11} className="fill-current" /> : a.kind === 'comment' ? <MessageCircle size={11} /> : <UserPlus size={11} />}
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] leading-snug">
                    <b>{a.actor}</b>{' '}
                    {a.kind === 'like'
                      ? `gefällt „${a.post_title ?? 'dein Training'}“`
                      : a.kind === 'comment'
                        ? `hat kommentiert: „${(a.body ?? '').slice(0, 80)}“`
                        : 'ist jetzt mit dir befreundet'}
                  </span>
                  <span className="text-[13px] text-fg-3">{timeAgo(a.created_at)}</span>
                </span>
                {a.created_at > seenAt && <span className="size-2.5 shrink-0 rounded-full bg-[#ff4d6d]" aria-label="neu" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}
