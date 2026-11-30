import { cn } from '../lib/cn'

/** Bildmarke: Langhantel auf dunklem Grund (identisch mit dem App-Icon) */
export function Logo({ className, plain }: { className?: string; plain?: boolean }) {
  return (
    <svg viewBox="0 0 512 512" className={cn('shrink-0', className)} aria-hidden>
      {!plain && <rect width="512" height="512" rx="116" fill="#0b0c0e" />}
      <g fill="#c6f432">
        <rect x="60" y="244" width="392" height="24" rx="12" />
        <rect x="142" y="150" width="50" height="212" rx="25" />
        <rect x="320" y="150" width="50" height="212" rx="25" />
        <rect x="98" y="196" width="36" height="120" rx="18" />
        <rect x="378" y="196" width="36" height="120" rx="18" />
      </g>
    </svg>
  )
}
