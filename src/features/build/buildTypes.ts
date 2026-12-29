import type { DrawShape } from 'chessground/draw'
import type { Move, Repertoire } from '../../db/schema'

export type Toast = { type: 'info' | 'error'; message: string } | null
export type Mode = 'build' | 'train'
export type TrainRunKind = 'full' | 'selection' | 'random' | 'fsrs'
/** « home » : l’écran « Aujourd’hui ». */
export type ListView = 'home' | 'repertoires' | 'puzzles' | 'progress'
export type View = ListView | 'session'
export type AnnotationTool = 'none' | 'arrow' | 'circle'
export type AnnotationBrush = NonNullable<DrawShape['brush']>
export type AnimationSpeed = 'very_fast' | 'fast' | 'medium' | 'slow'
export type PlaybackSettings = {
  animationSpeed: AnimationSpeed
  replayMoves: boolean
  soundOn: boolean
}

export type Modal =
  | {
      kind: 'trainStart'
      fullCount: number
      selectionCount: number
      hasSelection: boolean
    }
  | {
      kind: 'trainRandomConfig'
      maxCount: number
      hasSelection: boolean
      selectionMaxCount: number
    }
  | { kind: 'confirmDeleteMove'; move: Move }
  | { kind: 'confirmDeleteRepertoire'; repertoire: Repertoire }
  | null
