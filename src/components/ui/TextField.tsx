import { Eye, EyeOff } from 'lucide-react'
import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { cn } from '../../lib/cn'

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label: string
  hint?: ReactNode
  error?: string | null
  icon?: ReactNode
}

export const TextField = forwardRef<HTMLInputElement, Props>(function TextField(
  { label, hint, error, icon, type = 'text', className, id: idProp, ...rest },
  ref,
) {
  const autoId = useId()
  const id = idProp ?? autoId
  const [reveal, setReveal] = useState(false)
  const isPassword = type === 'password'

  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block px-1 text-[13px] font-medium text-fg-2">
        {label}
      </label>
      <div
        className={cn(
          'flex h-14 items-center gap-3 rounded-[16px] bg-surface-2 px-4 ring-inset transition-shadow focus-within:ring-2',
          error ? 'ring-2 ring-danger' : 'focus-within:ring-accent-fg/60',
        )}
      >
        {icon && <span className="text-fg-3">{icon}</span>}
        <input
          ref={ref}
          id={id}
          type={isPassword && reveal ? 'text' : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${id}-desc` : undefined}
          className="h-full min-w-0 flex-1 bg-transparent text-[17px] outline-none"
          {...rest}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setReveal((r) => !r)}
            className="-mr-2 flex size-11 items-center justify-center rounded-full text-fg-3 active:bg-surface-3"
            aria-label={reveal ? 'Passwort verbergen' : 'Passwort anzeigen'}
          >
            {reveal ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
        )}
      </div>
      {(error || hint) && (
        <p id={`${id}-desc`} className={cn('mt-1.5 px-1 text-[13px]', error ? 'text-danger' : 'text-fg-3')}>
          {error || hint}
        </p>
      )}
    </div>
  )
})
