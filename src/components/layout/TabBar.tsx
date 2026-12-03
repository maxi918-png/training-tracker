import { motion } from 'motion/react'
import { CalendarDays, ChartLine, CircleUser, Dumbbell, House, Users } from 'lucide-react'
import { NavLink } from 'react-router'
import { cn } from '../../lib/cn'
import { haptic } from '../../lib/haptics'
import { unreadCount, useFeed } from '../../data/feed'

const tabs = [
  { to: '/', label: 'Start', icon: House, end: true },
  { to: '/training', label: 'Training', icon: Dumbbell, end: false },
  { to: '/feed', label: 'Feed', icon: Users, end: false },
  { to: '/verlauf', label: 'Verlauf', icon: CalendarDays, end: false },
  { to: '/fortschritt', label: 'Fortschritt', icon: ChartLine, end: false },
  { to: '/profil', label: 'Profil', icon: CircleUser, end: false },
]

export function TabBar({ trainingActive }: { trainingActive: boolean }) {
  const unread = useFeed(unreadCount)
  return (
    <nav
      aria-label="Hauptnavigation"
      className="glass pointer-events-auto border-t border-line pb-[max(env(safe-area-inset-bottom),6px)]"
    >
      <ul className="mx-auto flex max-w-xl px-0.5">
        {tabs.map(({ to, label, icon: Icon, end }) => (
          <li key={to} className="flex-1">
            <NavLink
              to={to}
              end={end}
              onClick={() => haptic()}
              className="flex h-[56px] flex-col items-center justify-center gap-[3px]"
            >
              {({ isActive }) => (
                <>
                  <span className="relative flex h-8 w-12 items-center justify-center">
                    {isActive && (
                      <motion.span
                        layoutId="tab-pill"
                        className="absolute inset-0 rounded-full bg-accent-soft"
                        transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                      />
                    )}
                    <Icon
                      size={23}
                      strokeWidth={isActive ? 2.4 : 2}
                      className={cn('relative transition-colors', isActive ? 'text-accent-fg' : 'text-fg-3')}
                    />
                    {to === '/feed' && unread > 0 && (
                      <span className="absolute right-1 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#ff4d6d] px-1 text-[10px] font-bold text-white ring-2 ring-[var(--bg)]">
                        {unread > 9 ? '9+' : unread}
                      </span>
                    )}
                    {to === '/training' && trainingActive && (
                      <span className="absolute right-2.5 top-0.5 flex size-2.5">
                        <span className="absolute inset-0 animate-ping rounded-full bg-accent opacity-70" />
                        <span className="relative size-2.5 rounded-full bg-accent ring-2 ring-[var(--bg)]" />
                      </span>
                    )}
                  </span>
                  <span
                    className={cn(
                      'text-[10px] font-semibold tracking-[0.01em] transition-colors',
                      isActive ? 'text-fg' : 'text-fg-3',
                    )}
                  >
                    {label}
                  </span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
