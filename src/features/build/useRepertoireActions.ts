import { Download, Pencil, Share2, Trash2 } from 'lucide-react'

import { useI18n } from '../../i18n'
import type { MenuAction } from './components/ActionMenu'

export type RepertoireActionHandlers = {
  onRename: (repertoireId: string) => void
  onExport: (repertoireId: string) => void
  onShare: (repertoireId: string) => void
  onDelete: (repertoireId: string) => void
}

/** The same four actions in the list of repertoires and in Build. */
export function useRepertoireActions(handlers: RepertoireActionHandlers) {
  const { t } = useI18n()
  return (repertoireId: string): MenuAction[] => [
    { label: t({ en: 'Rename', fr: 'Renommer' }), Icon: Pencil, onSelect: () => handlers.onRename(repertoireId) },
    { label: t({ en: 'Export as PGN', fr: 'Exporter en PGN' }), Icon: Download, onSelect: () => handlers.onExport(repertoireId) },
    { label: t({ en: 'Share', fr: 'Partager' }), Icon: Share2, onSelect: () => handlers.onShare(repertoireId) },
    {
      label: t({ en: 'Delete', fr: 'Supprimer' }),
      Icon: Trash2,
      danger: true,
      separated: true,
      onSelect: () => handlers.onDelete(repertoireId),
    },
  ]
}
