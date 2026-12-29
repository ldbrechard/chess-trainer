import type { ReactNode } from 'react'

import { useI18n } from '../../../i18n'

export function ModalFrame({
  title,
  children,
  actions,
  onClose,
}: {
  title: string
  children: ReactNode
  actions: ReactNode
  onClose: () => void
}) {
  const { t } = useI18n()
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-[520px] rounded-xl border border-[var(--border)] bg-white p-5 text-left shadow-[var(--shadow)]">
        <div className="flex items-start justify-between gap-3">
          <div className="text-lg font-bold leading-snug text-[var(--text-h)]">{title}</div>
          <button
            type="button"
            className="-mr-2 -mt-2 size-11 shrink-0 rounded-lg text-base hover:bg-[var(--accent-bg)]"
            onClick={onClose}
            aria-label={t({ en: 'Close', fr: 'Fermer' })}
          >
            ✕
          </button>
        </div>
        <div className="mt-3">{children}</div>
        <div className="mt-4 flex justify-end gap-4">{actions}</div>
      </div>
    </div>
  )
}
