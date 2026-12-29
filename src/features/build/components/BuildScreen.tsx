import { useEffect, useState, type ReactNode } from 'react'
import {
  ArrowUpDown,
  ArrowUpRight,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Circle,
  ClipboardCopy,
  Dumbbell,
  Settings,
  Zap,
} from 'lucide-react'

import { SyncErrorNotice } from '../../../components/SyncCloudIndicator'
import type { MoveForest } from '../../../chess/moveTree'
import type { Move, Repertoire } from '../../../db/schema'
import { useI18n } from '../../../i18n'
import type { AnnotationBrush, AnnotationTool } from '../buildTypes'
import { describeMoveCount } from '../labels'
import type { Engine } from '../useEngine'
import { ActionMenu, type MenuAction } from './ActionMenu'
import { EnginePanel } from './EnginePanel'
import { MoveList, type VariationHandlers } from './MoveList'
import { MoveNote, type MoveNoteDraft } from './MoveNote'
import { OpeningExplorer } from './OpeningExplorer'

export type BuildScreenProps = VariationHandlers & {
  /** `null` while it is being read. */
  repertoire: Repertoire | null
  moveCount: number
  phone: boolean
  busy: boolean
  board: ReactNode
  fen: string
  forest: MoveForest
  path: readonly Move[]
  /** Move that leads to the position on the board. */
  move: Move | null
  /** Positions the main button asks: the variation shown, or everything at the start. */
  reviewCount: number
  onReview: () => void
  paused: { remaining: number; total: number } | null
  onResume: () => void
  onOtherTraining: () => void
  onPuzzles: () => void
  onOpenSettings: () => void
  /** Rename, export, share, delete. */
  repertoireActions: MenuAction[]
  onBack: () => void
  onSelect: (move: Move) => void
  onStart: () => void
  onPrevious: () => void
  onNext: () => void
  onEnd: () => void
  onFlip: () => void
  tool: AnnotationTool
  brush: AnnotationBrush
  onTool: (tool: AnnotationTool) => void
  onBrush: (brush: AnnotationBrush) => void
  onSaveNote: (moveId: string, note: MoveNoteDraft) => Promise<void>
  engine: Engine
  onPlayUci: (uci: string) => void
}

const BRUSHES = ['green', 'red', 'blue'] as const satisfies readonly AnnotationBrush[]

type PhoneTab = 'moves' | 'note' | 'engine'

export function BuildScreen(props: BuildScreenProps) {
  const { repertoire, phone, board, path, move } = props
  const { t } = useI18n()
  const [tab, setTab] = useState<PhoneTab>('moves')

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  const moves =
    props.moveCount > 0 ? (
      <MoveList
        forest={props.forest}
        path={path}
        onSelect={props.onSelect}
        onPromote={props.onPromote}
        onMoveUp={props.onMoveUp}
        onCopy={props.onCopy}
        onDelete={props.onDelete}
      />
    ) : repertoire ? (
      <p className="page-text">
        {t({
          en: 'Play your first move on the board: it is added to the repertoire.',
          fr: "Jouez votre premier coup sur l'échiquier : il s'ajoute au répertoire.",
        })}
      </p>
    ) : null

  const note = move ? (
    <MoveNote key={move.id} move={move} depth={path.length - 1} onSave={props.onSaveNote} onDelete={props.onDelete} />
  ) : (
    <section className="note">
      <h2>{t({ en: 'Your note', fr: 'Votre note' })}</h2>
      <p>{t({ en: 'Choose a move to write a note on it.', fr: 'Choisissez un coup pour y mettre une note.' })}</p>
    </section>
  )

  const analysis = (
    <>
      <EnginePanel fen={props.fen} engine={props.engine} />
      <OpeningExplorer fen={props.fen} evaluate={props.engine.evaluate} onPlayMove={props.onPlayUci} />
    </>
  )

  if (phone) {
    const tabs: Array<{ id: PhoneTab; label: string }> = [
      { id: 'moves', label: t({ en: 'Moves', fr: 'Coups' }) },
      { id: 'note', label: t({ en: 'Note', fr: 'Note' }) },
      { id: 'engine', label: t({ en: 'Engine', fr: 'Moteur' }) },
    ]
    return (
      <main className="session-screen build-phone">
        <Head {...props} />
        <div className="build-sync">
          <SyncErrorNotice />
        </div>
        <Paused {...props} />
        <div className="session-board">{board}</div>
        <Controls {...props} />
        <div className="build-tabs">
          {tabs.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
        <div className="build-panel">{tab === 'moves' ? moves : tab === 'note' ? note : analysis}</div>
      </main>
    )
  }

  return (
    <main className="session-screen build">
      <Head {...props} />
      <Paused {...props} />
      <div className="build-columns">
        <section className="build-moves">
          <h2>{t({ en: 'Moves', fr: 'Coups' })}</h2>
          {moves}
        </section>
        <section className="build-board" aria-label={t({ en: 'Board', fr: 'Échiquier' })}>
          <div className="session-board">{board}</div>
          <Controls {...props} />
        </section>
        <div className="build-detail">
          {note}
          {analysis}
        </div>
      </div>
    </main>
  )
}

function Head(props: BuildScreenProps) {
  const { repertoire, phone, moveCount, move } = props
  const { t } = useI18n()
  const side = repertoire?.side === 'white' ? t({ en: 'White', fr: 'Blancs' }) : t({ en: 'Black', fr: 'Noirs' })
  const actions: MenuAction[] = [
    ...(moveCount > 0
      ? [
          { label: t({ en: 'Other training…', fr: 'Autre entraînement…' }), Icon: Dumbbell, onSelect: props.onOtherTraining },
          {
            label: move
              ? t({ en: 'Puzzles from this position', fr: 'Puzzles depuis cette position' })
              : t({ en: 'Puzzles on this repertoire', fr: 'Puzzles sur ce répertoire' }),
            Icon: Zap,
            onSelect: props.onPuzzles,
          },
        ]
      : []),
    ...(move
      ? [{ label: t({ en: 'Copy this line as PGN', fr: 'Copier cette ligne en PGN' }), Icon: ClipboardCopy, onSelect: () => props.onCopy(move) }]
      : []),
    { label: t({ en: 'Board settings', fr: "Réglages de l'échiquier" }), Icon: Settings, onSelect: props.onOpenSettings },
    ...props.repertoireActions.map((action, i) => (i === 0 ? { ...action, separated: true } : action)),
  ]

  return (
    <header className="build-head">
      {phone ? (
        <button
          type="button"
          className="session-icon-btn"
          aria-label={t({ en: 'Back', fr: 'Retour' })}
          onClick={props.onBack}
        >
          <ChevronLeft size={22} aria-hidden />
        </button>
      ) : null}
      <h1>{repertoire?.title ?? ''}</h1>
      {repertoire && !phone ? <span className="build-size">{`${side}, ${describeMoveCount(t, moveCount)}`}</span> : null}
      {props.reviewCount > 0 ? (
        <button
          type="button"
          className="session-btn is-primary"
          disabled={props.busy}
          title={t({ en: 'Positions to play: {count}', fr: 'Positions à jouer : {count}' }, { count: props.reviewCount })}
          onClick={props.onReview}
        >
          {phone
            ? t({ en: 'Review', fr: 'Réviser' })
            : move
              ? t({ en: 'Review this variation', fr: 'Réviser cette variante' })
              : t({ en: 'Review everything', fr: 'Tout réviser' })}
        </button>
      ) : null}
      {repertoire ? <ActionMenu label={t({ en: 'More actions', fr: 'Autres actions' })} actions={actions} /> : null}
    </header>
  )
}

function Paused({ paused, busy, onResume }: BuildScreenProps) {
  const { t } = useI18n()
  if (!paused) return null
  return (
    <div className="build-paused">
      <span>
        {paused.remaining === 1
          ? t({ en: 'Session paused: 1 of {total} positions left.', fr: 'Session en pause : il reste 1 position sur {total}.' }, { total: paused.total })
          : t(
              { en: 'Session paused: {remaining} of {total} positions left.', fr: 'Session en pause : il reste {remaining} positions sur {total}.' },
              paused,
            )}
      </span>
      <button type="button" className="session-btn" disabled={busy} onClick={onResume}>
        {t({ en: 'Resume', fr: 'Reprendre' })}
      </button>
    </div>
  )
}

function Controls(props: BuildScreenProps) {
  const { phone, tool, brush, path } = props
  const { t } = useI18n()
  const steps = [
    { label: t({ en: 'Go to the start', fr: 'Revenir au début' }), Icon: ChevronFirst, run: props.onStart, disabled: path.length === 0 },
    { label: t({ en: 'Previous move', fr: 'Coup précédent' }), Icon: ChevronLeft, run: props.onPrevious, disabled: path.length === 0 },
    { label: t({ en: 'Next move', fr: 'Coup suivant' }), Icon: ChevronRight, run: props.onNext, disabled: false },
    { label: t({ en: 'Go to the end', fr: 'Aller à la fin' }), Icon: ChevronLast, run: props.onEnd, disabled: false },
  ]
  const tools = [
    { id: 'arrow', label: t({ en: 'Arrow', fr: 'Flèche' }), name: t({ en: 'Draw an arrow', fr: 'Dessiner une flèche' }), Icon: ArrowUpRight },
    { id: 'circle', label: t({ en: 'Circle', fr: 'Cercle' }), name: t({ en: 'Draw a circle', fr: 'Dessiner un cercle' }), Icon: Circle },
  ] as const
  const brushNames = {
    green: t({ en: 'Green', fr: 'Vert' }),
    red: t({ en: 'Red', fr: 'Rouge' }),
    blue: t({ en: 'Blue', fr: 'Bleu' }),
  }
  const flip = (
    <button
      type="button"
      className="session-icon-btn"
      aria-label={t({ en: 'Flip the board', fr: "Retourner l'échiquier" })}
      title={t({ en: 'Flip the board', fr: "Retourner l'échiquier" })}
      onClick={props.onFlip}
    >
      <ArrowUpDown size={20} aria-hidden />
    </button>
  )

  return (
    <div className="build-controls">
      <div>
        {steps.map(({ label, Icon, run, disabled }) => (
          <button key={label} type="button" className="session-icon-btn" aria-label={label} title={label} disabled={disabled} onClick={run}>
            <Icon size={20} aria-hidden />
          </button>
        ))}
      </div>
      {phone ? flip : null}
      <div role="group" aria-label={t({ en: 'Draw on the board', fr: "Dessiner sur l'échiquier" })}>
        {tools.map(({ id, label, name, Icon }) => (
          <button
            key={id}
            type="button"
            className={phone ? 'session-icon-btn' : 'session-btn'}
            aria-label={name}
            aria-pressed={tool === id}
            onClick={() => props.onTool(tool === id ? 'none' : id)}
          >
            <Icon size={18} aria-hidden />
            {phone ? null : label}
          </button>
        ))}
      </div>
      {phone ? null : flip}
      {tool === 'none' ? null : (
        <div className="build-brushes" role="group" aria-label={t({ en: 'Colour', fr: 'Couleur' })}>
          {BRUSHES.map((color) => (
            <button
              key={color}
              type="button"
              className={`is-${color}`}
              aria-label={brushNames[color]}
              title={brushNames[color]}
              aria-pressed={brush === color}
              onClick={() => props.onBrush(color)}
            />
          ))}
          <span>
            {tool === 'arrow'
              ? t({ en: 'Drag from one square to another.', fr: "Glissez d'une case à l'autre." })
              : t({ en: 'Choose a square.', fr: 'Choisissez une case.' })}
          </span>
        </div>
      )}
    </div>
  )
}
