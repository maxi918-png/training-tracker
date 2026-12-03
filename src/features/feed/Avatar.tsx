import { avatarHue, initials } from '../../lib/feed'

/** Rundes Profilbild mit Initialen; optional mit Wochenring (Anteil am Wochenziel) */
export function Avatar({ name, userId, size = 40, ring }: { name: string; userId: string; size?: number; ring?: number }) {
  const hue = avatarHue(userId)
  const inner = ring == null ? size : size - 10
  const R = (size - 3) / 2
  const C = 2 * Math.PI * R
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      {ring != null && (
        <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden>
          <circle cx={size / 2} cy={size / 2} r={R} fill="none" stroke="var(--surface-3)" strokeWidth={3} />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={R}
            fill="none"
            stroke="var(--accent-fg)"
            strokeWidth={3}
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - Math.max(0, Math.min(1, ring)))}
            style={{ transition: 'stroke-dashoffset 0.6s ease-out' }}
          />
        </svg>
      )}
      <span
        aria-hidden
        className="flex items-center justify-center rounded-full font-bold text-white"
        style={{
          width: inner,
          height: inner,
          fontSize: Math.round(inner * 0.38),
          background: `linear-gradient(145deg, hsl(${hue} 62% 52%), hsl(${hue} 58% 36%))`,
        }}
      >
        {initials(name)}
      </span>
    </span>
  )
}
