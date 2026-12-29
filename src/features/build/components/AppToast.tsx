import { useEffect } from 'react'
import { X } from 'lucide-react'

import { useI18n } from '../../../i18n'
import type { Toast } from '../buildTypes'

const INFO_DURATION_MS = 4000

/** Message at the bottom of any page. An error stays until it is closed. */
export function AppToast({ toast, onClose }: { toast: NonNullable<Toast>; onClose: () => void }) {
  const { t } = useI18n()

  useEffect(() => {
    if (toast.type === 'error') return
    const timer = window.setTimeout(onClose, INFO_DURATION_MS)
    return () => window.clearTimeout(timer)
  }, [onClose, toast])

  return (
    <div className={toast.type === 'error' ? 'app-toast is-error' : 'app-toast'} role={toast.type === 'error' ? 'alert' : 'status'}>
      <span>{toast.message}</span>
      <button type="button" aria-label={t({ en: 'Close', fr: 'Fermer' })} onClick={onClose}>
        <X size={18} aria-hidden />
      </button>
    </div>
  )
}
