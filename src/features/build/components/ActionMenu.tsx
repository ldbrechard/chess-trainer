import { useEffect, useRef, useState } from 'react'
import { Ellipsis, type LucideIcon } from 'lucide-react'

export type MenuAction = {
  label: string
  Icon: LucideIcon
  onSelect: () => void
  danger?: boolean
  /** Starts a new group. */
  separated?: boolean
}

/** « … » button that opens a list of actions. */
export function ActionMenu({ label, actions }: { label: string; actions: readonly MenuAction[] }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      buttonRef.current?.focus()
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div className="action-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="session-icon-btn"
        aria-label={label}
        title={label}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Ellipsis size={20} aria-hidden />
      </button>
      {open ? (
        <ul>
          {actions.map(({ label: text, Icon, onSelect, danger, separated }) => (
            <li key={text} className={separated ? 'is-separated' : undefined}>
              <button
                type="button"
                className={danger ? 'is-danger' : undefined}
                onClick={() => {
                  setOpen(false)
                  onSelect()
                }}
              >
                <Icon size={18} aria-hidden />
                {text}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
