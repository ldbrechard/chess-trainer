import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Ellipsis } from 'lucide-react'

import type { MoveForest, MoveNode } from '../../../chess/moveTree'
import type { Move } from '../../../db/schema'
import { useI18n } from '../../../i18n'
import { describeMoveCount } from '../labels'
import { buildMoveRows, continuation, countMoves } from '../moveRows'
import { formatMoveWithNag, moveNumberPrefix, numberedLine } from '../notation'

export type VariationHandlers = {
  /** Makes the variation the main line. */
  onPromote: (move: Move) => void
  /** Moves the variation to the top of the variations of the same move. */
  onMoveUp: (move: Move) => void
  onCopy: (move: Move) => void
  onDelete: (move: Move) => void
}

type Props = VariationHandlers & {
  forest: MoveForest
  /** From the start to the position on the board. */
  path: readonly Move[]
  onSelect: (move: Move) => void
}

type ListState = Props & {
  currentId: string | null
  opened: ReadonlySet<string>
  onToggle: (node: MoveNode) => void
}

/** The main line on rows, with each variation folded under the move it replaces. */
export function MoveList(props: Props) {
  const { path, onSelect } = props
  const currentId = path.at(-1)?.id ?? null
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set(path.map((m) => m.id)))
  const [shownId, setShownId] = useState(currentId)
  if (shownId !== currentId) {
    // The variations that lead to the position on the board are always unfolded when it changes.
    setShownId(currentId)
    setOpened(new Set([...opened, ...path.map((m) => m.id)]))
  }

  useEffect(() => {
    // Scrolls the list alone: the board must not move.
    const scroller = scrollerRef.current
    const current = scroller?.querySelector('[aria-current]')
    if (!scroller) return
    if (!current) {
      scroller.scrollTop = 0
      return
    }
    const list = scroller.getBoundingClientRect()
    const row = current.getBoundingClientRect()
    if (row.top < list.top) scroller.scrollTop -= list.top - row.top + 48
    else if (row.bottom > list.bottom) scroller.scrollTop += row.bottom - list.bottom + 48
  }, [currentId])

  const onToggle = (node: MoveNode) => {
    const next = new Set(opened)
    if (next.delete(node.move.id)) {
      setOpened(next)
    } else {
      setOpened(next.add(node.move.id))
      onSelect(node.move)
    }
  }

  return (
    <div className="moves" ref={scrollerRef}>
      <Line {...props} currentId={currentId} opened={opened} onToggle={onToggle} line={props.forest} depth={0} />
    </div>
  )
}

function Line({ line, depth, ...state }: ListState & { line: MoveForest; depth: number }) {
  const rows = useMemo(() => buildMoveRows(line, depth), [line, depth])
  return (
    <ol>
      {rows.map((row) =>
        row.kind === 'variation' ? (
          <Variation key={row.node.move.id} {...state} node={row.node} depth={row.depth} canMoveUp={row.canMoveUp} />
        ) : (
          <li key={(row.white ?? row.black)!.id} className="moves-row">
            <span className="moves-number">{row.number}.</span>
            {row.white ? <MoveButton move={row.white} {...state} /> : <span className="moves-gap">…</span>}
            {row.black ? <MoveButton move={row.black} {...state} /> : <span className="moves-gap" />}
          </li>
        ),
      )}
    </ol>
  )
}

function MoveButton({ move, currentId, onSelect }: { move: Move } & Pick<ListState, 'currentId' | 'onSelect'>) {
  return (
    <button type="button" aria-current={move.id === currentId ? 'true' : undefined} onClick={() => onSelect(move)}>
      {formatMoveWithNag(move)}
    </button>
  )
}

function Variation({
  node,
  depth,
  canMoveUp,
  ...state
}: ListState & { node: MoveNode; depth: number; canMoveUp: boolean }) {
  const { t } = useI18n()
  const [actionsOpen, setActionsOpen] = useState(false)
  const { move } = node
  const open = state.opened.has(move.id)
  const name = `${moveNumberPrefix(depth, true)}${formatMoveWithNag(move)}`
  const line = useMemo(() => [node], [node])
  const actions = [
    {
      label: t({ en: 'Promote', fr: 'Promouvoir' }),
      title: t({ en: 'Make it the main line', fr: 'En faire la ligne principale' }),
      run: state.onPromote,
    },
    ...(canMoveUp
      ? [{ label: t({ en: 'Move up', fr: 'Monter' }), title: t({ en: 'Show it first', fr: 'La montrer en premier' }), run: state.onMoveUp }]
      : []),
    { label: t({ en: 'Copy', fr: 'Copier' }), title: t({ en: 'Copy as PGN', fr: 'Copier en PGN' }), run: state.onCopy },
    {
      label: t({ en: 'Delete', fr: 'Supprimer' }),
      title: t({ en: 'Delete the variation', fr: 'Supprimer la variante' }),
      run: state.onDelete,
    },
  ]

  return (
    <li className="moves-variation">
      <div className="moves-variation-head">
        <button type="button" aria-expanded={open} onClick={() => state.onToggle(node)}>
          {open ? <ChevronDown size={18} aria-hidden /> : <ChevronRight size={18} aria-hidden />}
          <strong>{name}</strong>
          <span className="moves-next">{open ? '' : numberedLine(continuation(node, 3), depth + 1)}</span>
          <span>{describeMoveCount(t, countMoves(node))}</span>
        </button>
        <button
          type="button"
          className="moves-more"
          aria-label={t({ en: 'Actions on the variation {name}', fr: 'Actions sur la variante {name}' }, { name })}
          aria-expanded={actionsOpen}
          onClick={() => setActionsOpen((v) => !v)}
        >
          <Ellipsis size={20} aria-hidden />
        </button>
      </div>
      {actionsOpen ? (
        <div className="moves-actions">
          {actions.map(({ label, title, run }) => (
            <button
              key={label}
              type="button"
              className="session-btn"
              title={title}
              onClick={() => {
                setActionsOpen(false)
                run(move)
              }}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
      {open ? <Line {...state} line={line} depth={depth} /> : null}
    </li>
  )
}
