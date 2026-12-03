import { Share2, Users } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { sharePost, unsharePost } from '../../data/actions'
import { dropPost } from '../../data/feed'
import { useData } from '../../data/store'
import { haptic } from '../../lib/haptics'
import { toast } from '../../lib/toast'

/** „Im Feed geteilt“ bzw. „Im Feed teilen“ – für Trainings und Läufe */
export function FeedShareRow({ workoutId, runId, className }: { workoutId?: string; runId?: string; className?: string }) {
  const post = useData((s) =>
    Object.values(s.local.posts ?? {}).find((p) => (workoutId ? p.workout_id === workoutId : p.run_id === runId)),
  )
  const target = workoutId ? { workoutId } : { runId: runId! }

  if (post)
    return (
      <div className={`flex items-center gap-3 rounded-[16px] bg-accent-soft px-4 py-2.5 ${className ?? ''}`}>
        <Users size={18} className="shrink-0 text-accent-fg" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-accent-fg">Im Feed geteilt</span>
          <span className="block text-[12.5px] text-fg-2">Deine Freunde sehen eine Zusammenfassung</span>
        </span>
        <button
          onClick={() => {
            unsharePost(post.id)
            dropPost(post.id)
            toast.info('Aus dem Feed genommen')
          }}
          className="flex h-11 shrink-0 items-center px-2 text-[14px] font-semibold text-fg-2 active:text-fg"
        >
          Entfernen
        </button>
      </div>
    )

  return (
    <Button
      variant="secondary"
      full
      icon={<Share2 size={18} />}
      className={className}
      onClick={() => {
        if (!sharePost(target)) return toast.error('Noch nichts zu teilen', 'Trag zuerst einen Satz ein.')
        haptic('success')
        toast.success('Im Feed geteilt', 'Deine Freunde sehen jetzt eine Zusammenfassung.')
      }}
    >
      Im Feed teilen
    </Button>
  )
}
