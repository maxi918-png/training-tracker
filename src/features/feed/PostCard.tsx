import { AnimatePresence, motion } from 'motion/react'
import { Dumbbell, Footprints, Heart, MessageCircle, Trophy } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { toggleLike, type FeedPost } from '../../data/feed'
import { timeAgo } from '../../lib/feed'
import { fmtDuration, fmtInt, fmtLongDate, fmtVolume } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { fmtHm, fmtKm, fmtPace, fmtRunTime } from '../../lib/running'
import { cn } from '../../lib/cn'
import { Avatar } from './Avatar'

/** „Gefällt Anna, Tom und 3 weiteren“ */
export function likersText(post: Pick<FeedPost, 'likers' | 'like_count' | 'liked'>): string | null {
  if (post.like_count === 0) return null
  const names = post.likers.slice(0, 2)
  const rest = post.like_count - names.length
  if (!names.length) return `Gefällt ${post.like_count} ${post.like_count === 1 ? 'Person' : 'Personen'}`
  return `Gefällt ${names.join(', ')}${rest > 0 ? ` und ${rest} ${rest === 1 ? 'weiterer Person' : 'weiteren'}` : ''}`
}

/** Ein Beitrag im Feed. Antippen öffnet die Details, doppelt tippen gibt ein Like. */
export function PostCard({ post, myName, onOpen }: { post: FeedPost; myName: string; onOpen: (post: FeedPost, focusComment?: boolean) => void }) {
  const [burst, setBurst] = useState(0)
  const lastTap = useRef(0)
  const single = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const s = post.summary

  const like = () => {
    haptic(post.liked ? 'light' : 'success')
    void toggleLike(post.id, myName)
  }

  const onBodyTap = () => {
    const now = Date.now()
    if (now - lastTap.current < 280) {
      clearTimeout(single.current)
      lastTap.current = 0
      if (!post.liked) like()
      setBurst((b) => b + 1)
      return
    }
    lastTap.current = now
    single.current = setTimeout(() => onOpen(post), 280)
  }

  return (
    <article className="card overflow-hidden">
      <div onClick={onBodyTap} className="cursor-pointer select-none p-4 pb-3" role="button" aria-label={`Beitrag von ${post.author} öffnen`}>
        <header className="flex items-center gap-3">
          <Avatar name={post.author} userId={post.user_id} size={40} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold">
              {post.own ? 'Du' : post.author}
              <span className="font-normal text-fg-3"> · {timeAgo(post.created_at)}</span>
            </p>
            <p className="flex items-center gap-1 truncate text-[13px] text-fg-3">
              {s.type === 'run' ? <Footprints size={13} /> : <Dumbbell size={13} />}
              {s.type === 'run' ? 'Laufen' : 'Krafttraining'} · {fmtLongDate(post.activity_date)}
            </p>
          </div>
        </header>

        <div className="relative">
          <h3 className="mt-3 text-[20px] font-bold leading-tight tracking-tight">
            {s.type === 'run' ? `${s.title} · ${fmtKm(s.distance_m)}` : s.title}
          </h3>

          {s.type === 'workout' ? (
            <div className="mt-3 grid grid-cols-3 gap-2">
              <Stat label="Dauer" value={s.durationMin != null && s.durationMin > 0 ? fmtDuration(s.durationMin) : '–'} />
              <Stat label="Sätze" value={fmtInt(s.sets)} />
              <Stat label="Volumen" value={fmtVolume(s.volume)} />
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-3 gap-2">
              <Stat label="Zeit" value={fmtRunTime(s.duration_s)} />
              <Stat label="Pace" value={`${fmtPace(s.pace)}`} unit="/km" />
              <Stat label={s.elevation_gain_m ? 'Höhe' : 'Puls Ø'} value={s.elevation_gain_m ? fmtHm(s.elevation_gain_m) : s.avg_heart_rate ? `${s.avg_heart_rate}` : '–'} />
            </div>
          )}

          {/* Highlights */}
          {s.type === 'workout' && s.prs.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1.5">
              {s.prs.slice(0, 3).map((p, i) => (
                <li key={i} className="flex items-center gap-2 rounded-[12px] bg-gold-soft px-3 py-2 text-[14px]">
                  <Trophy size={15} className="shrink-0 text-gold" />
                  <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                  <span className="shrink-0 text-fg-2">
                    {p.label}: <b className="text-fg">{p.value}</b>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {s.type === 'run' && s.record && s.className && (
            <p className="mt-3 flex items-center gap-2 rounded-[12px] bg-gold-soft px-3 py-2 text-[14px] font-semibold">
              <Trophy size={15} className="text-gold" />
              Bestwert in der {s.className}
              {s.classPace ? <span className="ml-auto font-normal text-fg-2">{fmtPace(s.classPace)} /km</span> : null}
            </p>
          )}

          {s.type === 'workout' && s.exercises.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1">
              {s.exercises.slice(0, 3).map((e, i) => (
                <li key={i} className="flex items-baseline gap-2 text-[14px]">
                  <span className="min-w-0 flex-1 truncate font-medium">{e.name}</span>
                  <span className="shrink-0 text-fg-3">
                    {e.sets} × · {e.best}
                  </span>
                </li>
              ))}
              {s.exercises.length > 3 && <li className="text-[13px] text-fg-3">+ {s.exercises.length - 3} weitere Übungen</li>}
            </ul>
          )}

          {post.caption && <p className="mt-3 whitespace-pre-wrap break-words text-[15px] leading-snug">{post.caption}</p>}

          {/* Herz beim Doppeltippen */}
          <AnimatePresence>
            {burst > 0 && (
              <motion.span
                key={burst}
                initial={{ opacity: 0, scale: 0.4 }}
                animate={{ opacity: [0, 1, 1, 0], scale: [0.4, 1.15, 1, 1.1] }}
                transition={{ duration: 0.8, times: [0, 0.25, 0.7, 1] }}
                onAnimationComplete={() => setBurst(0)}
                className="pointer-events-none absolute inset-0 flex items-center justify-center"
                aria-hidden
              >
                <Heart size={84} className="fill-[#ff4d6d] text-[#ff4d6d] drop-shadow-[0_6px_18px_rgb(255_77_109/0.45)]" />
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </div>

      <footer className="flex items-center gap-1 border-t border-line px-2 py-1">
        <ActionButton
          label={post.liked ? 'Gefällt mir nicht mehr' : 'Gefällt mir'}
          pressed={post.liked}
          onClick={like}
          icon={
            <motion.span key={String(post.liked)} initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 600, damping: 15 }}>
              <Heart size={21} strokeWidth={2.2} className={cn(post.liked && 'fill-[#ff4d6d] text-[#ff4d6d]')} />
            </motion.span>
          }
          count={post.like_count}
        />
        <ActionButton
          label="Kommentieren"
          onClick={() => onOpen(post, true)}
          icon={<MessageCircle size={21} strokeWidth={2.2} />}
          count={post.comment_count}
        />
        {likersText(post) && (
          <button onClick={() => onOpen(post)} className="ml-auto min-w-0 truncate px-2 text-[13px] text-fg-3">
            {likersText(post)}
          </button>
        )}
      </footer>
    </article>
  )
}

function Stat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="rounded-[14px] bg-surface-2 px-3 py-2">
      <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-fg-3">{label}</p>
      <p className="font-display truncate text-[17px] font-semibold tracking-tight">
        {value}
        {unit && <span className="ml-0.5 text-[12px] font-medium text-fg-2">{unit}</span>}
      </p>
    </div>
  )
}

function ActionButton({ icon, count, label, onClick, pressed }: { icon: ReactNode; count: number; label: string; onClick: () => void; pressed?: boolean }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      className="flex h-11 min-w-[60px] items-center gap-1.5 rounded-full px-3 text-[15px] font-semibold text-fg-2 active:bg-surface-2"
    >
      {icon}
      {count > 0 && <span className="font-display">{count}</span>}
    </button>
  )
}
