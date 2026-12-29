import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import type { Key } from 'chessground/types'
import type { DrawShape } from 'chessground/draw'

import { Board } from '../../components/Board'
import { computeDests } from '../../chess/computeDests'
import { buildMoveForest, pickMainLineChild } from '../../chess/moveTree'
import type { Move, Repertoire, Side } from '../../db/schema'
import {
  addMove,
  createRepertoire,
  deleteMoveSubtree,
  deleteRepertoire,
  getMove,
  getRepertoire,
  listChildrenMoves,
  listAllMoves,
  listRepertoires,
  promoteVariation,
  promoteMoveToMainLine,
  updateMove,
  updateRepertoireMetadata,
  updateRepertoireNotificationSettings,
} from '../../db/repertoireRepo'
import { buildFsrsTrainQueue, recordPositionFsrsReview } from '../../db/fsrsRepo'
import { db } from '../../db/schema'
import {
  computeCurrentStreak,
  dayKeyFromTimestamp,
  insertTrainRun,
  listTrainRuns,
  touchTrainActivityDay,
} from '../../db/trainStatsRepo'
import { exportRepertoireToPgn } from '../../lib/pgnImportExport'
import { ImportRepertoireModal } from '../repertoire/ImportRepertoireModal'
import { ShareRepertoireModal } from '../repertoire/ShareRepertoireModal'
import { useDevice } from '../../hooks/useDevice'
import { useI18n } from '../../i18n'
import { useAppShellStore } from '../../stores/appShellStore'
import { subscribeRepertoireSync } from '../../sync/repertoireSync'
import {
  compareRepertoiresByLastTrainDesc,
  computeTrainPositionsForRepertoire,
  expectedTrainReplies,
  isBoardMoveRejected,
  lineToPgnMoves,
  rejectBoardMove,
  sanToMoveKeys,
  sideToTurn,
  sleep,
} from './buildHelpers'
import type {
  AnnotationBrush,
  AnnotationTool,
  ListView,
  Modal,
  PlaybackSettings,
  Toast,
  TrainRunKind,
} from './buildTypes'
import {
  completePosition,
  createTrainSession,
  followsLines,
  helpPosition,
  isPending,
  keepExistingPositions,
  nextLinePosition,
  nextQueuedPosition,
  openMoveIds,
  remainingCount,
  summarizeTrainSession,
  type TrainPosition,
  type TrainRating,
  type TrainSession,
} from './trainSession'
import { describeMisses, summarizeSchedule, type TrainReport } from './trainReport'
import { buildTodayPlan, type RepertoireInput, type TodayPlan } from './todayPlan'
import { summarizeProgress, type ProgressSummary } from './progress'
import { positionsFrom, reviewStart } from './moveRows'
import { formatMoveWithNag, moveNumberPrefix } from './notation'
import { persistPlaybackSettings, readPlaybackSettings, SPEED_DELAY_MS } from './playbackSettings'
import { useEngine } from './useEngine'
import { usePuzzles, type PuzzleScope } from './usePuzzles'
import { useRepertoireActions, type RepertoireActionHandlers } from './useRepertoireActions'
import { AppHeader, AppTabBar } from './components/AppNav'
import { AppToast } from './components/AppToast'
import { BuildScreen } from './components/BuildScreen'
import { CreateRepertoireModal } from './components/CreateRepertoireModal'
import { ModalFrame } from './components/ModalFrame'
import type { MoveNoteDraft } from './components/MoveNote'
import { ProgressScreen } from './components/ProgressScreen'
import { PuzzlesScreen } from './components/PuzzlesScreen'
import { RepertoiresScreen } from './components/RepertoiresScreen'
import { SettingsPopup } from './components/SettingsPanel'
import { TodayScreen } from './components/TodayScreen'
import { TrainScreen, type TrainOutcome } from './components/TrainScreen'
import { TrainSummaryScreen } from './components/TrainSummaryScreen'

const NO_SHAPES: DrawShape[] = []
const NO_DESTS = new Map<Key, Key[]>()

export function BuildMode() {
  const { t } = useI18n()
  const device = useDevice()
  const view = useAppShellStore((s) => s.view)
  const setView = useAppShellStore((s) => s.setView)
  const mode = useAppShellStore((s) => s.mode)
  const setMode = useAppShellStore((s) => s.setMode)
  const settingsOpen = useAppShellStore((s) => s.settingsOpen)
  const setSettingsOpen = useAppShellStore((s) => s.setSettingsOpen)
  const [importOpen, setImportOpen] = useState(false)
  const [createRepertoireOpen, setCreateRepertoireOpen] = useState(false)
  const [createRepertoireSide, setCreateRepertoireSide] = useState<Side | null>(null)
  const [shareTarget, setShareTarget] = useState<{ id: string; title: string } | null>(null)
  const [renameTarget, setRenameTarget] = useState<Repertoire | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [renameDescriptionDraft, setRenameDescriptionDraft] = useState('')
  const [repertoires, setRepertoires] = useState<Repertoire[]>([])
  const [overview, setOverview] = useState<{ plan: TodayPlan; progress: ProgressSummary } | null>(null)
  const todayPlan = overview?.plan ?? null
  const [activeRepertoireId, setActiveRepertoireId] = useState<string | null>(null)
  const [activeRepertoire, setActiveRepertoire] = useState<Repertoire | null>(null)
  /** The active repertoire once its moves are on screen; `null` while it is being read. */
  const [loadedRepertoireId, setLoadedRepertoireId] = useState<string | null>(null)
  /** Repertoire whose daily session starts as soon as it is loaded. */
  const [reviewToStart, setReviewToStart] = useState<string | null>(null)
  /** Where the back button of Build goes. */
  const lastListViewRef = useRef<ListView>('home')

  const [currentNodeId, setCurrentNodeId] = useState<string | null>(null)
  const [path, setPath] = useState<Move[]>([])
  const [children, setChildren] = useState<Move[]>([])
  const [allMoves, setAllMoves] = useState<Move[]>([])

  const [toast, setToast] = useState<Toast>(null)
  const closeToast = useCallback(() => setToast(null), [])
  const [busy, setBusy] = useState(false)
  const [playbackSettings, setPlaybackSettings] = useState<PlaybackSettings>(() => readPlaybackSettings())
  const notificationsSupported = typeof window !== 'undefined' && 'Notification' in window
  const [flipBoard, setFlipBoard] = useState(false)
  const [showDests, setShowDests] = useState(true)
  const [showBoardAnnotations, setShowBoardAnnotations] = useState(true)
  const [shapesByFen, setShapesByFen] = useState<Record<string, DrawShape[]>>({})
  const [annotationTool, setAnnotationTool] = useState<AnnotationTool>('none')
  const [annotationBrush, setAnnotationBrush] = useState<AnnotationBrush>('green')
  const [pendingArrowFrom, setPendingArrowFrom] = useState<Key | null>(null)
  const [pendingArrowTo, setPendingArrowTo] = useState<Key | null>(null)
  const arrowDragFromRef = useRef<Key | null>(null)
  /** True while a user drag is being applied — avoids setBusy() + await flushing a Board update with stale FEN. */
  const boardInteractionInFlightRef = useRef(false)
  const [modal, setModal] = useState<Modal>(null)
  const [fsrsQueuePreviewCount, setFsrsQueuePreviewCount] = useState<number | null>(null)

  const [trainRunActive, setTrainRunActive] = useState(false)
  const [trainRunSuspended, setTrainRunSuspended] = useState(false)
  const suspendedResumeNodeIdRef = useRef<string | null>(null)
  /** Position the board is being taken to, move by move; `undefined` when it is not moving. */
  const replayTargetRef = useRef<TrainPosition | undefined>(undefined)
  const [trainSession, setTrainSession] = useState<TrainSession | null>(null)
  const [trainCombo, setTrainCombo] = useState(0)
  const [trainMissPulse, setTrainMissPulse] = useState(false)
  const [trainOutcome, setTrainOutcome] = useState<TrainOutcome | null>(null)
  const [trainReport, setTrainReport] = useState<TrainReport | null>(null)
  const [hintStep, setHintStep] = useState<0 | 1 | 2>(0)
  const [replayingSequence, setReplayingSequence] = useState(false)
  const [randomCountDraft, setRandomCountDraft] = useState(10)
  const [randomScopeSelected, setRandomScopeSelected] = useState(false)
  const [trainMainLineOnly, setTrainMainLineOnly] = useState(true)
  const [trainFoundAnswerIds, setTrainFoundAnswerIds] = useState<string[]>([])
  const [trainGreyAutoShapes, setTrainGreyAutoShapes] = useState<DrawShape[]>([])
  /** Openings chosen for the puzzles; by default, the repertoire opened last. */
  const [puzzleChoice, setPuzzleChoice] = useState<Omit<PuzzleScope, 'side'> | null>(null)

  const trainMovesPlayedRef = useRef(0)

  const currentFen = useMemo(() => {
    if (path.length === 0) return new Chess().fen()
    return path[path.length - 1]!.fen
  }, [path])

  const chess = useMemo(() => {
    const c = new Chess()
    try {
      c.load(currentFen)
    } catch {
      // Keep a legal board if stored FEN is corrupt — avoids blanking the whole UI.
      return new Chess()
    }
    return c
  }, [currentFen])

  const turnColor = chess.turn() === 'w' ? 'white' : 'black'
  const dests = useMemo(() => computeDests(chess), [chess])
  const forest = useMemo(() => buildMoveForest(allMoves), [allMoves])
  const movesById = useMemo(() => {
    const map = new Map<string, Move>()
    for (const move of allMoves) {
      map.set(move.id, move)
    }
    return map
  }, [allMoves])
  const isUsersTurn = useMemo(() => {
    if (!activeRepertoire) return false
    return chess.turn() === sideToTurn(activeRepertoire.side)
  }, [activeRepertoire, chess])

  const trainPositions = useMemo(() => {
    if (!activeRepertoire) return []
    return computeTrainPositionsForRepertoire(activeRepertoire.side, allMoves)
  }, [activeRepertoire, allMoves])

  const selectionTrainPositions = useMemo(
    () => positionsFrom(currentNodeId, movesById, trainPositions),
    [currentNodeId, movesById, trainPositions],
  )
  /** What the main button of Build asks: the variation on the board, or everything from the start. */
  const variationReview = useMemo(() => {
    const scopeRootId = reviewStart(currentNodeId, movesById, trainPositions)
    return { scopeRootId, positions: positionsFrom(scopeRootId, movesById, trainPositions) }
  }, [currentNodeId, movesById, trainPositions])

  const trainSummary = trainSession ? summarizeTrainSession(trainSession) : null
  const trainTotal = trainSummary?.total ?? 0
  const trainRemaining = trainSession ? remainingCount(trainSession) : 0
  const expectedTrainRepliesList = useMemo((): Move[] => {
    if (mode !== 'train' || !isUsersTurn) return []
    return expectedTrainReplies(children, trainMainLineOnly)
  }, [children, isUsersTurn, mode, trainMainLineOnly])

  const trainRepliesRemaining = useMemo(() => {
    if (expectedTrainRepliesList.length === 0) return 0
    const found = new Set(trainFoundAnswerIds)
    return expectedTrainRepliesList.filter((m) => !found.has(m.id)).length
  }, [expectedTrainRepliesList, trainFoundAnswerIds])

  /** Next answer to find here: what the hint points to, and what is shown after a mistake. */
  const trainTarget = useMemo(() => {
    if (mode !== 'train') return null
    if (!isUsersTurn) return null
    const found = new Set(trainFoundAnswerIds)
    const move = expectedTrainRepliesList.find((m) => !found.has(m.id))
    if (!move) return null
    const keys = sanToMoveKeys(currentFen, move.notation)
    return keys ? { move, ...keys } : null
  }, [currentFen, expectedTrainRepliesList, isUsersTurn, mode, trainFoundAnswerIds])
  const trainHelp =
    trainTarget && !replayingSequence && trainSession?.helped?.position === currentNodeId ? trainSession.helped : null
  const trainWrongMove = trainHelp?.wrongMove ?? null
  const shownFrom = trainWrongMove != null || hintStep > 0 ? trainTarget?.from : undefined
  const shownTo = trainWrongMove != null || hintStep === 2 ? trainTarget?.to : undefined
  /** After a mistake, an arrow for each move; for a hint, a ring on the piece, then on its square too. */
  const trainAutoShapes = useMemo((): DrawShape[] => {
    const brush = 'sessionRight'
    if (!shownFrom) return trainGreyAutoShapes
    if (trainWrongMove == null) {
      const rings: DrawShape[] = [{ orig: shownFrom, brush }]
      if (shownTo) rings.push({ orig: shownTo, brush })
      return [...trainGreyAutoShapes, ...rings]
    }
    const played = sanToMoveKeys(currentFen, trainWrongMove)
    return [
      ...trainGreyAutoShapes,
      ...(played ? [{ orig: played.from, dest: played.to, brush: 'sessionWrong' }] : []),
      { orig: shownFrom, dest: shownTo, brush },
    ]
  }, [currentFen, shownFrom, shownTo, trainGreyAutoShapes, trainWrongMove])
  const boardOrientation: 'white' | 'black' = flipBoard
    ? activeRepertoire?.side === 'black'
      ? 'white'
      : 'black'
    : activeRepertoire?.side === 'black'
      ? 'black'
      : 'white'
  const boardDests = showDests ? dests : new Map<Key, Key[]>()
  const currentShapes = shapesByFen[currentFen] ?? []
  const speedDelay = SPEED_DELAY_MS[playbackSettings.animationSpeed]
  const annotationPreviewAutoShapes = useMemo((): DrawShape[] => {
    if (annotationTool !== 'arrow') return []
    if (!pendingArrowFrom || !pendingArrowTo || pendingArrowFrom === pendingArrowTo) return []
    const brush = annotationBrush as DrawShape['brush']
    return [{ orig: pendingArrowFrom, dest: pendingArrowTo, brush }]
  }, [annotationBrush, annotationTool, pendingArrowFrom, pendingArrowTo])

  const isAnnotating = mode === 'build' && annotationTool !== 'none'
  useEffect(() => {
    persistPlaybackSettings(playbackSettings)
  }, [playbackSettings])

  useEffect(() => {
    if (view !== 'session') lastListViewRef.current = view
  }, [view])

  const toggleRepertoireNotifications = useCallback(() => {
    if (!activeRepertoireId) return
    const nextEnabled = !(activeRepertoire?.notificationsEnabled === true)
    void (async () => {
      if (nextEnabled && notificationsSupported && Notification.permission === 'default') {
        try {
          await Notification.requestPermission()
        } catch {
          // ignore request failures
        }
      }
      await updateRepertoireNotificationSettings(activeRepertoireId, { notificationsEnabled: nextEnabled })
      const rep = await getRepertoire(activeRepertoireId)
      setActiveRepertoire(rep ?? null)
    })()
  }, [activeRepertoire?.notificationsEnabled, activeRepertoireId, notificationsSupported])

  useEffect(() => {
    if (!notificationsSupported) return
    if (Notification.permission !== 'granted') return

    let cancelled = false

    const runReminderCheck = async () => {
      const today = dayKeyFromTimestamp(Date.now())
      const swReg =
        'serviceWorker' in navigator ? await navigator.serviceWorker.ready.catch(() => null) : null

      const reps = await listRepertoires()
      for (const rep of reps) {
        if (cancelled) return
        if (rep.notificationsEnabled !== true) continue

        const show = async (title: string, body: string, tag: string) => {
          const payload = {
            body,
            tag,
            icon: '/app-icon.png',
            badge: '/app-icon.png',
          }
          if (swReg) await swReg.showNotification(title, payload)
          else new Notification(title, payload)
        }

        const lastTrainDayKey = rep.lastTrainDayKey

        // Daily reminder (once/day/repertoire): mention FSRS queue size to continue streak.
        if (rep.lastDailyReminderDayKey !== today && lastTrainDayKey !== today) {
          const moves = await listAllMoves(rep.id)
          const trainable = computeTrainPositionsForRepertoire(rep.side, moves)
          const fsrsCount = (await buildFsrsTrainQueue(rep.id, trainable)).length
          if (fsrsCount > 0) {
            const streak = rep.trainStreak ?? 0
            await show(
              t({ en: 'Keep your streak alive', fr: 'Continue ta série' }),
              t(
                {
                  en: '{title}: {count} FSRS positions due today. Streak: {streak} day(s).',
                  fr: '{title} : {count} positions FSRS à revoir aujourd’hui. Série : {streak} jour(s).',
                },
                { title: rep.title, count: fsrsCount, streak },
              ),
              `daily-streak-${rep.id}-${today}`,
            )
            await updateRepertoireNotificationSettings(rep.id, { lastDailyReminderDayKey: today })
            rep.lastDailyReminderDayKey = today
          }
        }

        // 48h inactivity reminder (once/day/repertoire) when no recent training.
        if (lastTrainDayKey && rep.lastInactivityReminderDayKey !== today && lastTrainDayKey !== today) {
          const [y, mo, da] = lastTrainDayKey.split('-').map(Number)
          const lastTrainApproxMs = new Date(y, mo - 1, da, 12, 0, 0, 0).getTime()
          const elapsedHours = (Date.now() - lastTrainApproxMs) / (1000 * 60 * 60)
          if (elapsedHours >= 48) {
            await show(
              t({ en: '48h without training', fr: '48h sans entraînement' }),
              t(
                {
                  en: '{title}: it has been more than 48 hours since your last training run.',
                  fr: '{title} : plus de 48h depuis ton dernier entraînement.',
                },
                { title: rep.title },
              ),
              `inactivity-48h-${rep.id}-${today}`,
            )
            await updateRepertoireNotificationSettings(rep.id, {
              lastInactivityReminderDayKey: today,
            })
            rep.lastInactivityReminderDayKey = today
          }
        }
      }
    }

    void runReminderCheck()
    const intervalId = window.setInterval(() => {
      void runReminderCheck()
    }, 30 * 60 * 1000)

    return () => {
      cancelled = true
      window.clearInterval(intervalId)
    }
  }, [notificationsSupported, t])

  const overviewRequestRef = useRef(0)

  const refreshRepertoireOverview = useCallback(async () => {
    const request = ++overviewRequestRef.current
    const reps = await listRepertoires()
    setRepertoires(reps)

    const inputs = new Map<string, RepertoireInput>()
    await Promise.all(
      reps.map(async (rep) => {
        const moves = await listAllMoves(rep.id)
        const cards = await db.fsrsCards.where('repertoireId').equals(rep.id).toArray()
        const fsrsFirstDayKey = (await db.repertoires.get(rep.id))?.fsrsFirstDayKey
        const { id, title, description, side } = rep
        inputs.set(id, { id, title, description, side, fsrsFirstDayKey, moves, cards })
      }),
    )
    const [runs, streak] = await Promise.all([listTrainRuns({}), computeCurrentStreak()])
    // A newer request has read the database after this one.
    if (request !== overviewRequestRef.current) return reps
    const now = new Date()
    const repertoires = [...reps].sort(compareRepertoiresByLastTrainDesc).map((rep) => inputs.get(rep.id)!)
    const plan = buildTodayPlan({ repertoires, runs, streak, now })
    setOverview({ plan, progress: summarizeProgress({ plan, repertoires, runs, now }) })
    return reps
  }, [])

  useEffect(() => {
    ;(async () => {
      const reps = await refreshRepertoireOverview()
      if (!activeRepertoireId && reps[0]?.id) setActiveRepertoireId(reps[0].id)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    // The app can stay open overnight: what is due changes with the day.
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || todayPlan == null) return
      if (todayPlan.dayKey !== dayKeyFromTimestamp(Date.now())) void refreshRepertoireOverview()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refreshRepertoireOverview, todayPlan])

  useEffect(() => {
    setLoadedRepertoireId(null)
    if (!activeRepertoireId) {
      setActiveRepertoire(null)
      setCurrentNodeId(null)
      setPath([])
      setChildren([])
      setMode('build')
      setModal(null)
      setTrainRunActive(false)
      setTrainRunSuspended(false)
      setTrainSession(null)
      setTrainReport(null)
      setHintStep(0)
      setSettingsOpen(false)
      setFlipBoard(false)
      setShowDests(true)
      setShowBoardAnnotations(true)
      setShapesByFen({})
      return
    }

    let cancelled = false
    ;(async () => {
      const [rep, kids, moves] = await Promise.all([
        getRepertoire(activeRepertoireId),
        listChildrenMoves({ repertoireId: activeRepertoireId, parentId: null }),
        listAllMoves(activeRepertoireId),
      ])
      if (cancelled) return
      setActiveRepertoire(rep ?? null)
      setCurrentNodeId(null)
      setPath([])
      setChildren(kids)
      setAllMoves(moves)
      setModal(null)
      setTrainRunActive(false)
      setTrainRunSuspended(false)
      setTrainSession(null)
      setTrainReport(null)
      setHintStep(0)
      setSettingsOpen(false)
      setFlipBoard(false)
      setShowDests(true)
      setShowBoardAnnotations(false)
      setLoadedRepertoireId(activeRepertoireId)
    })()
    return () => {
      cancelled = true
    }
  }, [activeRepertoireId, setMode, setSettingsOpen])

  useEffect(() => {
    // Hide annotations by default in Train; keep whatever user had in Build.
    if (mode === 'train') {
      setShowBoardAnnotations(false)
      setToast(null)
    }
  }, [mode])

  useEffect(() => {
    if (modal?.kind !== 'trainStart' || !activeRepertoireId) {
      setFsrsQueuePreviewCount(null)
      return
    }
    let cancelled = false
    setFsrsQueuePreviewCount(null)
    void buildFsrsTrainQueue(activeRepertoireId, trainPositions).then((q) => {
      if (!cancelled) setFsrsQueuePreviewCount(q.length)
    })
    return () => {
      cancelled = true
    }
  }, [modal, activeRepertoireId, trainPositions])

  const engine = useEngine(currentFen, view === 'session' && mode === 'build' && trainReport == null)

  useEffect(() => {
    if (!renameTarget) return
    setRenameDraft(renameTarget.title)
    setRenameDescriptionDraft(renameTarget.description ?? '')
  }, [renameTarget])

  useEffect(() => {
    setHintStep(0)
  }, [children.length, currentFen, mode])

  useEffect(() => {
    if (mode !== 'train') return
    setTrainFoundAnswerIds([])
    setTrainGreyAutoShapes([])
  }, [currentNodeId, isUsersTurn, mode])

  useEffect(() => {
    // Don't keep half-finished arrows when position changes.
    setPendingArrowFrom(null)
    setPendingArrowTo(null)
    arrowDragFromRef.current = null
  }, [annotationTool, currentFen])

  const toggleShape = useCallback((shape: DrawShape) => {
    setShapesByFen((prev) => {
      const existing = prev[currentFen] ?? []
      const same = (a: DrawShape, b: DrawShape) => a.orig === b.orig && a.dest === b.dest && a.brush === b.brush
      const idx = existing.findIndex((s) => same(s, shape))
      const next = idx >= 0 ? existing.filter((_, i) => i !== idx) : [...existing, shape]
      return { ...prev, [currentFen]: next }
    })
  }, [currentFen])

  const onAnnotateStart = useCallback(
    (sq: Key) => {
      if (mode !== 'build') return
      if (annotationTool === 'none') return

      // Ensure shapes are visible while using tools.
      if (!showBoardAnnotations) setShowBoardAnnotations(true)
      if (annotationTool === 'arrow') {
        setPendingArrowTo(null)
        arrowDragFromRef.current = sq
        setPendingArrowFrom(sq)
      }
    },
    [annotationTool, mode, showBoardAnnotations],
  )

  const onAnnotateMove = useCallback(
    (sq: Key | null) => {
      if (mode !== 'build') return
      if (annotationTool !== 'arrow') return
      setPendingArrowTo(sq)
    },
    [annotationTool, mode],
  )

  const onAnnotateEnd = useCallback(
    (sq: Key | null) => {
      if (mode !== 'build') return
      if (annotationTool === 'none') return

      if (!showBoardAnnotations) setShowBoardAnnotations(true)

      setPendingArrowTo(null)

      if (sq === null) {
        if (annotationTool === 'arrow') {
          arrowDragFromRef.current = null
          setPendingArrowFrom(null)
        }
        return
      }

      const brush = annotationBrush as DrawShape['brush']
      if (annotationTool === 'circle') {
        toggleShape({ orig: sq, brush } as DrawShape)
        return
      }

      const from = arrowDragFromRef.current ?? pendingArrowFrom
      arrowDragFromRef.current = null
      setPendingArrowFrom(null)
      if (!from) return
      if (from === sq) return
      toggleShape({ orig: from, dest: sq, brush } as DrawShape)
    },
    [annotationBrush, annotationTool, mode, pendingArrowFrom, showBoardAnnotations, toggleShape],
  )

  const refreshChildren = useCallback(async (repertoireId: string, parentId: string | null) => {
    const kids = await listChildrenMoves({ repertoireId, parentId })
    setChildren(kids)
  }, [])

  const refreshAllMoves = useCallback(async (repertoireId: string) => {
    const moves = await listAllMoves(repertoireId)
    setAllMoves(moves)
  }, [])

  const goToRoot = useCallback(async () => {
    if (!activeRepertoireId) return
    setCurrentNodeId(null)
    setPath([])
    await refreshChildren(activeRepertoireId, null)
  }, [activeRepertoireId, refreshChildren])

  /** After a sync changed the open repertoire: show its new content, and leave a position that is gone. */
  const reloadActiveRepertoire = useCallback(async () => {
    if (!activeRepertoireId) return
    setActiveRepertoire((await getRepertoire(activeRepertoireId)) ?? null)
    await refreshAllMoves(activeRepertoireId)
    if (currentNodeId != null && !(await getMove(currentNodeId))) await goToRoot()
    else await refreshChildren(activeRepertoireId, currentNodeId)
  }, [activeRepertoireId, currentNodeId, goToRoot, refreshAllMoves, refreshChildren])

  const pulledDuringRunRef = useRef(false)

  useEffect(
    () =>
      subscribeRepertoireSync((event) => {
        if (event.state !== 'done' || event.pulledIds.length === 0) return
        void (async () => {
          const reps = await refreshRepertoireOverview()
          if (!activeRepertoireId) setActiveRepertoireId(reps[0]?.id ?? null)
          else if (!event.pulledIds.includes(activeRepertoireId)) return
          else if (trainRunActive) pulledDuringRunRef.current = true
          else await reloadActiveRepertoire()
        })()
      }),
    [activeRepertoireId, refreshRepertoireOverview, reloadActiveRepertoire, trainRunActive],
  )

  useEffect(() => {
    // The moves of a running session do not change under the user: they are updated when it ends or pauses.
    if (trainRunActive || !pulledDuringRunRef.current) return
    pulledDuringRunRef.current = false
    void reloadActiveRepertoire()
  }, [reloadActiveRepertoire, trainRunActive])

  const replayToPositionId = useCallback(
    async (posId: string | null, animated = playbackSettings.replayMoves) => {
      if (!activeRepertoireId) return
      if (posId == null) {
        await goToRoot()
        return
      }
      if (!animated) {
        const nextPath: Move[] = []
        let cur: Move | undefined = movesById.get(posId)
        while (cur) {
          nextPath.push(cur)
          if (cur.parentId == null) break
          cur = movesById.get(cur.parentId)
        }
        nextPath.reverse()
        setPath(nextPath)
        setCurrentNodeId(posId)
        await refreshChildren(activeRepertoireId, posId)
        return
      }

      setReplayingSequence(true)
      replayTargetRef.current = posId
      try {
        const nextPath: Move[] = []
        let cur: Move | undefined = movesById.get(posId)
        while (cur) {
          nextPath.push(cur)
          if (cur.parentId == null) break
          cur = movesById.get(cur.parentId)
        }
        nextPath.reverse()

        setCurrentNodeId(null)
        setPath([])
        await refreshChildren(activeRepertoireId, null)
        await sleep(speedDelay.replayStart)

        for (let i = 0; i < nextPath.length; i += 1) {
          const partial = nextPath.slice(0, i + 1)
          const current = partial[partial.length - 1]!
          setPath(partial)
          setCurrentNodeId(current.id)
          await sleep(speedDelay.replayStep)
        }

        await refreshChildren(activeRepertoireId, posId)
      } finally {
        replayTargetRef.current = undefined
        setReplayingSequence(false)
      }
    },
    [activeRepertoireId, goToRoot, movesById, playbackSettings.replayMoves, refreshChildren, speedDelay.replayStart, speedDelay.replayStep],
  )

  const suspendTrainRun = useCallback(() => {
    if (!trainRunActive) return
    suspendedResumeNodeIdRef.current = replayTargetRef.current === undefined ? currentNodeId : replayTargetRef.current
    setTrainRunSuspended(true)
    setTrainRunActive(false)
    setMode('build')
    void refreshRepertoireOverview()
  }, [trainRunActive, currentNodeId, refreshRepertoireOverview, setMode])

  const rateTrainPosition = useCallback(
    async (kind: TrainRunKind, position: TrainPosition, rating: TrainRating) => {
      if (kind !== 'fsrs' || !activeRepertoireId) return
      await recordPositionFsrsReview(activeRepertoireId, position, rating)
    },
    [activeRepertoireId],
  )

  const finishTrainRun = useCallback(
    async (session: TrainSession, lastRating?: Promise<void>) => {
      if (!activeRepertoireId || !activeRepertoire) return
      const { total, passed, failed, misses } = summarizeTrainSession(session)
      const report: TrainReport = {
        title: activeRepertoire.title,
        side: activeRepertoire.side,
        total,
        passed,
        misses: describeMisses(misses, allMoves, trainMainLineOnly),
        schedule: null,
      }
      setTrainRunSuspended(false)
      setTrainRunActive(false)
      setTrainSession(null)
      setMode('build')
      setHintStep(0)
      setTrainReport(report)
      try {
        await lastRating
        await insertTrainRun({
          repertoireId: activeRepertoireId,
          kind: session.kind,
          scopeRootMoveId: session.scopeRootId,
          totalPositions: total,
          passed,
          failed,
          movesPlayed: trainMovesPlayedRef.current,
          misses: misses.map((m) => ({ positionId: m.position, playedMove: m.playedMove })),
        })
        const schedule = summarizeSchedule({
          cards: await db.fsrsCards.where('repertoireId').equals(activeRepertoireId).toArray(),
          trainPositions,
          streak: await computeCurrentStreak(),
          now: new Date(),
        })
        setTrainReport((prev) => (prev === report ? { ...report, schedule } : prev))
      } catch {
        /* ignore persistence errors */
      }
      // Home shows what is left for today: it must reflect this run.
      await refreshRepertoireOverview()
    },
    [activeRepertoire, activeRepertoireId, allMoves, refreshRepertoireOverview, setMode, trainMainLineOnly, trainPositions],
  )

  const resumeTrainRun = useCallback(async () => {
    if (!trainRunSuspended || !trainSession) return
    // The repertoire may have been edited while the run was paused.
    const session = keepExistingPositions(trainSession, trainPositions)
    if (session.positions.length === 0) {
      setTrainRunSuspended(false)
      setTrainSession(null)
      setToast({ type: 'info', message: t({ en: 'No trainable position found.', fr: 'Aucune position entraînable trouvée.' }) })
      return
    }
    if (remainingCount(session) === 0) {
      await finishTrainRun(session)
      return
    }
    const suspendedAt = suspendedResumeNodeIdRef.current
    const stillThere = suspendedAt == null || movesById.has(suspendedAt)
    const next = !followsLines(session)
      ? nextQueuedPosition(session)
      : stillThere
        ? suspendedAt
        : nextLinePosition(session, [], movesById)
    setTrainSession(session)
    setTrainOutcome(null)
    setTrainRunSuspended(false)
    setTrainRunActive(true)
    setMode('train')
    await replayToPositionId(next ?? null)
  }, [finishTrainRun, movesById, replayToPositionId, setMode, t, trainPositions, trainRunSuspended, trainSession])

  const startTrainRun = useCallback(
    async (options: {
      kind: TrainRunKind
      positions?: TrainPosition[]
      scopeRootId?: string | null
    }) => {
      if (!activeRepertoireId) return
      const session = createTrainSession(options.kind, options.positions ?? trainPositions, options.scopeRootId)
      if (session.positions.length === 0) return
      trainMovesPlayedRef.current = 0
      setTrainCombo(0)
      setTrainOutcome(null)
      setTrainReport(null)
      setTrainFoundAnswerIds([])
      setTrainGreyAutoShapes([])
      setTrainRunSuspended(false)
      setTrainSession(session)
      setTrainRunActive(true)
      setMode('train')
      await replayToPositionId((followsLines(session) ? session.scopeRootId : nextQueuedPosition(session)) ?? null)
    },
    [activeRepertoireId, replayToPositionId, setMode, trainPositions],
  )

  useEffect(() => {
    if (reviewToStart == null || loadedRepertoireId !== reviewToStart) return
    setReviewToStart(null)
    void (async () => {
      const queue = await buildFsrsTrainQueue(reviewToStart, trainPositions)
      if (queue.length === 0) {
        // Nothing left since the list was drawn: update it.
        await refreshRepertoireOverview()
        return
      }
      setView('session')
      await startTrainRun({ kind: 'fsrs', positions: queue })
    })()
  }, [loadedRepertoireId, refreshRepertoireOverview, reviewToStart, setView, startTrainRun, trainPositions])

  const openRepertoire = (repertoireId: string) => {
    setActiveRepertoireId(repertoireId)
    setMode('build')
    setView('session')
  }

  /** Today's session of a repertoire: it starts once its moves are loaded. */
  const reviewRepertoire = (repertoireId: string) => {
    setActiveRepertoireId(repertoireId)
    setReviewToStart(repertoireId)
  }

  const resumeFromList = () => {
    setView('session')
    void resumeTrainRun()
  }

  const openCreateRepertoire = (side: Side | null) => {
    setCreateRepertoireSide(side)
    setCreateRepertoireOpen(true)
  }

  const startRandomTrainRun = useCallback(
    async (opts: { count: number; scopeSelection: boolean }) => {
      const pool =
        opts.scopeSelection && currentNodeId != null ? selectionTrainPositions : trainPositions
      const max = pool.length
      const n = Math.max(0, Math.min(opts.count, max))
      if (n === 0) return

      const copy = [...pool]
      // Fisher–Yates shuffle (in place)
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[copy[i], copy[j]] = [copy[j], copy[i]]
      }
      const picked = copy.slice(0, n)
      await startTrainRun({
        kind: 'random',
        positions: picked,
        scopeRootId: opts.scopeSelection ? currentNodeId : null,
      })
    },
    [currentNodeId, selectionTrainPositions, startTrainRun, trainPositions],
  )

  const puzzleScope = useMemo((): PuzzleScope | null => {
    const withMoves = todayPlan?.repertoires.filter((rep) => rep.moveCount > 0) ?? []
    const find = (id: string | null | undefined) => withMoves.find((rep) => rep.id === id)
    const rep = find(puzzleChoice?.repertoireId) ?? find(activeRepertoireId) ?? withMoves[0]
    if (!rep) return null
    return { repertoireId: rep.id, side: rep.side, from: puzzleChoice?.repertoireId === rep.id ? puzzleChoice.from : null }
  }, [activeRepertoireId, puzzleChoice, todayPlan])
  const puzzles = usePuzzles({ active: view === 'puzzles', scope: puzzleScope })

  const truncatePathToNodeId = useCallback(
    (nodeId: string | null) => {
      if (nodeId == null) return []
      const idx = path.findIndex((m) => m.id === nodeId)
      if (idx === -1) return []
      return path.slice(0, idx + 1)
    },
    [path],
  )

  const goBack = useCallback(async () => {
    if (!activeRepertoireId) return
    if (path.length === 0) return
    const nextPath = path.slice(0, -1)
    setPath(nextPath)
    const nextNodeId = nextPath.length ? nextPath[nextPath.length - 1]!.id : null
    setCurrentNodeId(nextNodeId)
    await refreshChildren(activeRepertoireId, nextNodeId)
  }, [activeRepertoireId, path, refreshChildren])

  const goToEnd = useCallback(async () => {
    if (!activeRepertoireId) return
    let cursorId = currentNodeId
    let guard = 0
    while (guard < 256) {
      guard += 1
      const kids = await listChildrenMoves({ repertoireId: activeRepertoireId, parentId: cursorId })
      if (!kids.length) break
      const main = pickMainLineChild(kids)
      const target = main ?? kids[0]
      if (!target) break
      cursorId = target.id
    }
    await replayToPositionId(cursorId ?? null)
  }, [activeRepertoireId, currentNodeId, replayToPositionId])

  const selectVariant = useCallback(async (move: Move) => {
    if (!activeRepertoireId) return
    const nextPath: Move[] = []
    let cursor: Move | undefined = move
    while (cursor) {
      nextPath.push(cursor)
      if (cursor.parentId == null) break
      cursor = movesById.get(cursor.parentId)
    }
    nextPath.reverse()
    setPath(nextPath)
    setCurrentNodeId(move.id)
    await refreshChildren(activeRepertoireId, move.id)
  }, [activeRepertoireId, movesById, refreshChildren])

  const goForward = useCallback(async () => {
    if (!children.length) return
    const main = pickMainLineChild(children)
    const target = main ?? children[0]
    if (!target) return
    await selectVariant(target)
  }, [children, selectVariant])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (view !== 'session' || mode !== 'build' || trainReport != null) return
      if (busy || boardInteractionInFlightRef.current) return
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      if (document.querySelector('[aria-modal="true"]')) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return

      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        void goBack()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        void goForward()
      }
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [busy, goBack, goForward, mode, trainReport, view])

  const applyBuildMove = async (from: Key, to: Key, promotion?: string) => {
    if (!activeRepertoireId || !activeRepertoire) rejectBoardMove()
    if (busy || boardInteractionInFlightRef.current) rejectBoardMove()
    boardInteractionInFlightRef.current = true

    setToast(null)
    setHintStep(0)
    try {
      const c = new Chess()
      c.load(currentFen)

      const move = c.move({ from, to, promotion: promotion ?? 'q' })
      if (!move) rejectBoardMove()

      const notation = move.san
      const nextFen = c.fen()

      const parentId = currentNodeId
      const existingChildren = await listChildrenMoves({
        repertoireId: activeRepertoireId,
        parentId,
      })

      const existingSame = existingChildren.find((m) => m.notation === notation)
      if (existingSame) {
        await selectVariant(existingSame)
        return
      }

      const isFirstChildAtParent = existingChildren.length === 0

      const id = await addMove({
        repertoireId: activeRepertoireId,
        parentId,
        fen: nextFen,
        notation,
        comment: '',
        eval: undefined,
        isMainLine: isFirstChildAtParent ? true : undefined,
      })

      const newMove: Move = {
        id,
        repertoireId: activeRepertoireId,
        parentId,
        fen: nextFen,
        notation,
        comment: '',
        isMainLine: isFirstChildAtParent ? true : undefined,
      }

      await selectVariant(newMove)
      setBusy(true)
      await refreshChildren(activeRepertoireId, id)
      await refreshAllMoves(activeRepertoireId)
      await refreshRepertoireOverview()
    } catch (e) {
      if (isBoardMoveRejected(e)) throw e
      setToast({ type: 'error', message: t({ en: 'Error while saving move.', fr: 'Erreur lors de la sauvegarde du coup.' }) })
      rejectBoardMove()
    } finally {
      boardInteractionInFlightRef.current = false
      setBusy(false)
    }
  }

  const onBoardMoveBuild = async (from: Key, to: Key) => {
    await applyBuildMove(from, to, 'q')
  }

  const onPlayUci = (uci: string) => {
    // A refused move leaves the board as it is; an error already shows its message.
    applyBuildMove(uci.slice(0, 2) as Key, uci.slice(2, 4) as Key, uci[4]).catch(() => {})
  }

  /** A hint or a mistake: the position counts as not known, right away. */
  const noteTrainHelp = (wrongMove: string | null) => {
    setTrainCombo(0)
    if (!trainRunActive || !trainSession) return
    const { session, rating } = helpPosition(trainSession, currentNodeId, wrongMove)
    setTrainSession(session)
    if (rating) void rateTrainPosition(session.kind, currentNodeId, rating)
  }

  const onBoardMoveTrain = async (from: Key, to: Key) => {
    if (!activeRepertoireId || !activeRepertoire) rejectBoardMove()
    if (busy || replayingSequence || boardInteractionInFlightRef.current) rejectBoardMove()
    if (!isUsersTurn) rejectBoardMove()
    boardInteractionInFlightRef.current = true

    try {
      const c = new Chess()
      c.load(currentFen)

      const move = c.move({ from, to, promotion: 'q' })
      if (!move) rejectBoardMove()

      trainMovesPlayedRef.current += 1
      if (trainRunActive) void touchTrainActivityDay()

      const position = currentNodeId
      const expected = expectedTrainReplies(children, trainMainLineOnly)

      // Compared by squares: the board cannot express anything else (no choice of promotion piece here).
      const match = expected.find((m) => {
        if (trainFoundAnswerIds.includes(m.id)) return false
        const keys = sanToMoveKeys(currentFen, m.notation)
        return keys?.from === from && keys.to === to
      })
      if (!match) {
        setTrainMissPulse(true)
        window.setTimeout(() => setTrainMissPulse(false), 450)
        setHintStep(0)
        noteTrainHelp(move.san)
        rejectBoardMove()
      }

      const nextFound = [...trainFoundAnswerIds, match.id]
      const allFound = expected.every((m) => nextFound.includes(m.id))

      const greyBrush = 'paleGrey' as DrawShape['brush']
      setTrainGreyAutoShapes((prev) => [
        ...prev,
        { orig: move.from as Key, dest: move.to as Key, brush: greyBrush },
      ])
      setTrainFoundAnswerIds(nextFound)
      setHintStep(0)

      if (!allFound) {
        rejectBoardMove()
      }

      const advance = pickMainLineChild(children)
      if (!advance) rejectBoardMove()

      if (!trainRunActive || !trainSession) {
        await selectVariant(advance)
        return
      }

      setBusy(true)
      const helped = trainSession.helped?.position === position
      setTrainOutcome({ move: advance, depth: path.length, helped, comesBack: helped && isPending(trainSession, position) })
      await selectVariant(advance)
      if (!helped) setTrainCombo((x) => x + 1)
      const { session, rating } = completePosition(trainSession, position)
      setTrainSession(session)
      const rated = rating ? rateTrainPosition(session.kind, position, rating) : undefined

      const next = nextQueuedPosition(session)
      if (next === undefined) {
        void finishTrainRun(session, rated)
      } else if (!followsLines(session)) {
        // Leave the move on the board for a moment; the session may be suspended in the meantime.
        await sleep(speedDelay.nextLine)
        if (useAppShellStore.getState().mode === 'train') await replayToPositionId(next)
      }
    } catch (e) {
      if (isBoardMoveRejected(e)) throw e
      rejectBoardMove()
    } finally {
      boardInteractionInFlightRef.current = false
      setBusy(false)
    }
  }

  useEffect(() => {
    // Full repertoire / variation: play the opponent's moves, then go on with the next line.
    if (mode !== 'train' || !trainRunActive || !trainSession) return
    if (busy || replayingSequence || boardInteractionInFlightRef.current) return
    if (!followsLines(trainSession)) return

    const variants = allMoves.filter((m) => (m.parentId ?? null) === currentNodeId)
    if (isUsersTurn && variants.length > 0) return

    const open = openMoveIds(trainSession, movesById)
    const replies = variants.filter((m) => open.has(m.id))
    const reply = replies[Math.floor(Math.random() * replies.length)]

    const timer = window.setTimeout(
      () => {
        void (async () => {
          setBusy(true)
          setToast(null)
          try {
            if (reply) {
              await selectVariant(reply)
              return
            }
            const next = nextLinePosition(trainSession, path.map((m) => m.id), movesById)
            if (next !== undefined) await replayToPositionId(next)
          } finally {
            setBusy(false)
          }
        })()
      },
      reply ? speedDelay.autoReply : speedDelay.nextLine,
    )

    return () => window.clearTimeout(timer)
  }, [
    allMoves,
    busy,
    currentNodeId,
    isUsersTurn,
    mode,
    movesById,
    path,
    replayToPositionId,
    replayingSequence,
    selectVariant,
    speedDelay.autoReply,
    speedDelay.nextLine,
    trainRunActive,
    trainSession,
  ])

  const handleCreate = async (title: string, side: Side, description?: string): Promise<boolean> => {
    setBusy(true)
    setToast(null)
    try {
      const id = await createRepertoire({ title, side, description })
      await refreshRepertoireOverview()
      setActiveRepertoireId(id)
      setMode('build')
      return true
    } catch {
      setToast({ type: 'error', message: t({ en: 'Unable to create repertoire.', fr: 'Impossible de créer le répertoire.' }) })
      return false
    } finally {
      setBusy(false)
    }
  }

  const handleExportPgn = useCallback(async (repertoireId: string) => {
    const rep = await getRepertoire(repertoireId)
    if (!rep) return
    const moves = await listAllMoves(repertoireId)
    const pgn = exportRepertoireToPgn(rep, moves)
    const safe = rep.title.replace(/[^a-zA-Z0-9\-_ ]+/g, '_').trim().slice(0, 80) || 'repertoire'
    const blob = new Blob([pgn], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${safe}.pgn`
    a.click()
    URL.revokeObjectURL(url)
  }, [])

  const onPromoteVariant = useCallback(
    async (move: Move) => {
      if (!activeRepertoireId) return
      if (!move.id) return
      setBusy(true)
      setToast(null)
      try {
        await promoteVariation(move.id)
        await refreshAllMoves(activeRepertoireId)
        await refreshChildren(activeRepertoireId, move.parentId ?? null)
        await refreshRepertoireOverview()
      } catch {
        setToast({ type: 'error', message: t({ en: 'Unable to promote this variation.', fr: 'Impossible de promouvoir cette variante.' }) })
      } finally {
        setBusy(false)
      }
    },
    [activeRepertoireId, refreshAllMoves, refreshChildren, refreshRepertoireOverview, t],
  )

  const onMakeMainLine = useCallback(
    async (move: Move) => {
      if (!activeRepertoireId) return
      if (!move.id) return
      setBusy(true)
      setToast(null)
      try {
        await promoteMoveToMainLine(move.id)
        await refreshAllMoves(activeRepertoireId)
        await refreshChildren(activeRepertoireId, move.parentId ?? null)
        await refreshRepertoireOverview()
      } catch {
        setToast({ type: 'error', message: t({ en: 'Unable to set main line.', fr: 'Impossible de définir la ligne principale.' }) })
      } finally {
        setBusy(false)
      }
    },
    [activeRepertoireId, refreshAllMoves, refreshChildren, refreshRepertoireOverview, t],
  )

  const onCopyVariantPgn = useCallback(
    async (move: Move) => {
      const byId = movesById
      const pathFromRoot: Move[] = []
      let cursor: Move | undefined = move
      while (cursor) {
        pathFromRoot.push(cursor)
        cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined
      }
      pathFromRoot.reverse()

      const childrenByParent = new Map<string | null, Move[]>()
      for (const m of allMoves) {
        const k = m.parentId ?? null
        const list = childrenByParent.get(k)
        if (list) list.push(m)
        else childrenByParent.set(k, [m])
      }

      const continuation: Move[] = []
      let parentId: string | null = move.id
      while (parentId) {
        const children = childrenByParent.get(parentId) ?? []
        const main = pickMainLineChild(children)
        if (!main) break
        continuation.push(main)
        parentId = main.id
      }
      const line = [...pathFromRoot, ...continuation]
      const pgn = lineToPgnMoves(line)
      try {
        await navigator.clipboard.writeText(pgn)
        setToast({ type: 'info', message: t({ en: 'Variation PGN copied.', fr: 'PGN de la variante copié.' }) })
      } catch {
        setToast({ type: 'error', message: t({ en: 'Unable to copy variation PGN.', fr: 'Impossible de copier le PGN de la variante.' }) })
      }
    },
    [allMoves, movesById, t],
  )

  const selectedMove = useMemo(() => {
    if (currentNodeId == null) return null
    return movesById.get(currentNodeId) ?? null
  }, [currentNodeId, movesById])

  const boardLastMove = useMemo((): [Key, Key] | null => {
    const last = path.at(-1)
    const keys = last ? sanToMoveKeys(path.at(-2)?.fen ?? new Chess().fen(), last.notation) : null
    return keys ? [keys.from, keys.to] : null
  }, [path])

  const saveNote = useCallback(
    async (moveId: string, note: MoveNoteDraft) => {
      await updateMove(moveId, note)
      if (activeRepertoireId) await refreshAllMoves(activeRepertoireId)
    },
    [activeRepertoireId, refreshAllMoves],
  )

  /** The question, the correction and the summary take the whole window. */
  const inTrainSession = view === 'session' && (trainReport != null || (mode === 'train' && trainSession != null))

  const page: ListView = view === 'session' ? 'repertoires' : view
  const navigate = (next: ListView) => {
    setToast(null)
    setView(next)
  }
  const opening = busy || replayingSequence || reviewToStart != null
  const paused =
    trainSession && activeRepertoire
      ? { repertoireId: activeRepertoire.id, title: activeRepertoire.title, remaining: trainRemaining, total: trainTotal }
      : null

  const repertoireHandlers: RepertoireActionHandlers = {
    onRename: (id) => setRenameTarget(repertoires.find((rep) => rep.id === id) ?? null),
    onExport: (id) => void handleExportPgn(id),
    onShare: (id) => {
      const rep = repertoires.find((r) => r.id === id)
      if (rep) setShareTarget({ id, title: rep.title })
    },
    onDelete: (id) => {
      const repertoire = repertoires.find((rep) => rep.id === id)
      if (repertoire) setModal({ kind: 'confirmDeleteRepertoire', repertoire })
    },
  }
  const repertoireActions = useRepertoireActions(repertoireHandlers)

  return (
    <div className="web-shell flex flex-1 flex-col">
      {!device.isMobile && !inTrainSession ? (
        <AppHeader page={page} onNavigate={navigate} streak={todayPlan?.streak ?? 0} />
      ) : null}
      {view === 'session' && trainReport ? (
        <TrainSummaryScreen
          report={trainReport}
          onDone={() => {
            setTrainReport(null)
            setView('home')
          }}
        />
      ) : view === 'session' && mode === 'train' && trainSession && activeRepertoire ? (
        <TrainScreen
          title={activeRepertoire.title}
          side={activeRepertoire.side}
          session={trainSession}
          board={
            <Board
              fen={currentFen}
              dests={isUsersTurn ? dests : NO_DESTS}
              showDests={showDests}
              turnColor={turnColor}
              orientation={boardOrientation}
              onMove={onBoardMoveTrain}
              lastMove={boardLastMove}
              drawableEnabled={showBoardAnnotations}
              drawableVisible
              shapes={showBoardAnnotations ? currentShapes : NO_SHAPES}
              annotationAutoShapes={trainAutoShapes}
              onShapesChange={(next) => {
                setShapesByFen((prev) => ({ ...prev, [currentFen]: next }))
              }}
              annotationMode={false}
              touchMoveMode={device.isMobile}
            />
          }
          shaking={trainMissPulse}
          path={path}
          isAsking={trainRunActive && expectedTrainRepliesList.length > 0 && !busy && !replayingSequence}
          target={trainTarget}
          wrongMove={trainWrongMove}
          hintStep={hintStep}
          answersLeft={trainRepliesRemaining}
          answersFound={trainFoundAnswerIds.length}
          combo={trainCombo}
          outcome={trainOutcome}
          positionNote={showBoardAnnotations ? (selectedMove?.comment?.trim() ?? '') : ''}
          busy={busy || replayingSequence}
          onHint={() => {
            noteTrainHelp(null)
            setHintStep((prev) => (prev === 0 ? 1 : 2))
          }}
          onReplay={() => {
            setTrainOutcome(null)
            void replayToPositionId(currentNodeId, true)
          }}
          onSuspend={suspendTrainRun}
          onQuit={() => {
            suspendTrainRun()
            setView('home')
          }}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      ) : (
        <>
          {view === 'home' ? (
            <TodayScreen
              plan={todayPlan}
              paused={paused}
              busy={opening}
              phone={device.isMobile}
              onReview={reviewRepertoire}
              onResume={resumeFromList}
              onOpen={openRepertoire}
              onShowRepertoires={() => setView('repertoires')}
              onCreate={openCreateRepertoire}
              onImport={() => setImportOpen(true)}
            />
          ) : view === 'repertoires' ? (
            <RepertoiresScreen
              {...repertoireHandlers}
              plan={todayPlan}
              pausedId={paused?.repertoireId ?? null}
              busy={opening}
              phone={device.isMobile}
              onReview={reviewRepertoire}
              onResume={resumeFromList}
              onOpen={openRepertoire}
              onCreate={() => openCreateRepertoire(null)}
              onImport={() => setImportOpen(true)}
            />
          ) : view === 'puzzles' ? (
            <PuzzlesScreen
              puzzles={puzzles}
              scope={puzzleScope}
              repertoires={todayPlan?.repertoires ?? null}
              phone={device.isMobile}
              onChooseRepertoire={(repertoireId) => setPuzzleChoice({ repertoireId, from: null })}
              onShowRepertoires={() => setView('repertoires')}
            />
          ) : view === 'progress' ? (
            <ProgressScreen data={overview} phone={device.isMobile} onShowRepertoires={() => setView('repertoires')} />
          ) : (
            <BuildScreen
              key={activeRepertoireId}
              repertoire={loadedRepertoireId === activeRepertoireId ? activeRepertoire : null}
              moveCount={loadedRepertoireId === activeRepertoireId ? allMoves.length : 0}
              phone={device.isMobile}
              busy={opening}
              board={
                <Board
                  fen={currentFen}
                  dests={isAnnotating ? NO_DESTS : boardDests}
                  turnColor={turnColor}
                  orientation={boardOrientation}
                  onMove={isAnnotating ? undefined : onBoardMoveBuild}
                  lastMove={boardLastMove}
                  selectedSquare={annotationTool === 'arrow' ? pendingArrowFrom : null}
                  drawableEnabled={showBoardAnnotations}
                  drawableVisible={showBoardAnnotations}
                  shapes={currentShapes}
                  annotationAutoShapes={annotationPreviewAutoShapes}
                  onShapesChange={(next) => {
                    setShapesByFen((prev) => ({ ...prev, [currentFen]: next }))
                  }}
                  annotationMode={isAnnotating}
                  annotateVariant={annotationTool === 'none' ? null : annotationTool}
                  onAnnotateStart={onAnnotateStart}
                  onAnnotateMove={onAnnotateMove}
                  onAnnotateEnd={onAnnotateEnd}
                  touchMoveMode={device.isMobile}
                />
              }
              fen={currentFen}
              forest={forest}
              path={path}
              move={selectedMove}
              reviewCount={variationReview.positions.length}
              onReview={() =>
                void startTrainRun({
                  kind: variationReview.scopeRootId == null ? 'full' : 'selection',
                  positions: variationReview.positions,
                  scopeRootId: variationReview.scopeRootId,
                })
              }
              paused={paused}
              onResume={() => void resumeTrainRun()}
              onOtherTraining={() =>
                setModal({
                  kind: 'trainStart',
                  fullCount: trainPositions.length,
                  selectionCount: selectionTrainPositions.length,
                  hasSelection: currentNodeId != null,
                })
              }
              onPuzzles={() => {
                if (!activeRepertoireId) return
                const label = selectedMove ? `${moveNumberPrefix(path.length - 1, true)}${formatMoveWithNag(selectedMove)}` : ''
                setPuzzleChoice({ repertoireId: activeRepertoireId, from: selectedMove ? { moveId: selectedMove.id, label } : null })
                setView('puzzles')
              }}
              onOpenSettings={() => setSettingsOpen(true)}
              repertoireActions={activeRepertoireId ? repertoireActions(activeRepertoireId) : []}
              onBack={() => setView(lastListViewRef.current)}
              onSelect={(move) => void selectVariant(move)}
              onPromote={(move) => void onMakeMainLine(move)}
              onMoveUp={(move) => void onPromoteVariant(move)}
              onCopy={(move) => void onCopyVariantPgn(move)}
              onDelete={(move) => setModal({ kind: 'confirmDeleteMove', move })}
              onStart={() => void goToRoot()}
              onPrevious={() => void goBack()}
              onNext={() => void goForward()}
              onEnd={() => void goToEnd()}
              onFlip={() => setFlipBoard((v) => !v)}
              tool={annotationTool}
              brush={annotationBrush}
              onTool={setAnnotationTool}
              onBrush={setAnnotationBrush}
              onSaveNote={saveNote}
              engine={engine}
              onPlayUci={onPlayUci}
            />
          )}
          {device.isMobile ? <AppTabBar page={page} onNavigate={navigate} /> : null}
        </>
      )}

      {modal?.kind === 'trainStart' ? (
        <ModalFrame
          title={t({ en: 'Start training', fr: 'Démarrer un entraînement' })}
          onClose={() => setModal(null)}
          actions={
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className="counter"
                disabled={modal.fullCount === 0}
                onClick={() => {
                  setModal(null)
                  void startTrainRun({ kind: 'full' })
                }}
              >
                {t({ en: 'Full repertoire', fr: 'Tout le répertoire' })}
              </button>
              <button
                type="button"
                className="counter"
                disabled={!modal.hasSelection || currentNodeId == null || modal.selectionCount === 0}
                onClick={() => {
                  setModal(null)
                  void startTrainRun({
                    kind: 'selection',
                    positions: selectionTrainPositions,
                    scopeRootId: currentNodeId,
                  })
                }}
              >
                {t({ en: 'Selected variation', fr: 'Variante sélectionnée' })}
              </button>
              <button
                type="button"
                className="counter"
                disabled={modal.fullCount === 0}
                onClick={() => {
                  setModal({
                    kind: 'trainRandomConfig',
                    maxCount: modal.fullCount,
                    hasSelection: modal.hasSelection,
                    selectionMaxCount: modal.selectionCount,
                  })
                  setRandomScopeSelected(false)
                  setRandomCountDraft(Math.min(10, modal.fullCount))
                }}
              >
                {t({ en: 'Random positions', fr: 'Positions aléatoires' })}
              </button>
              <button
                type="button"
                className="counter"
                disabled={
                  modal.fullCount === 0 ||
                  fsrsQueuePreviewCount === null ||
                  fsrsQueuePreviewCount === 0
                }
                onClick={() => {
                  if (!activeRepertoireId) return
                  void (async () => {
                    const q = await buildFsrsTrainQueue(activeRepertoireId, trainPositions)
                    if (q.length === 0) {
                      setToast({ type: 'info', message: t({ en: 'No position in FSRS queue for now.', fr: 'Aucune position dans la file FSRS pour le moment.' }) })
                      return
                    }
                    setModal(null)
                    void startTrainRun({ kind: 'fsrs', positions: q })
                  })()
                }}
              >
                FSRS
                {fsrsQueuePreviewCount != null ? (
                  <span className="ml-1 font-mono text-[11px] opacity-90">({fsrsQueuePreviewCount})</span>
                ) : (
                  <span className="ml-1 font-mono text-[11px] opacity-60">(…)</span>
                )}
              </button>
            </div>
          }
        >
          <div className="space-y-2 text-sm">
            <div>
              {t({ en: 'Full repertoire', fr: 'Répertoire complet' })}: <span className="font-mono">{modal.fullCount}</span> {t({ en: 'positions', fr: 'positions' })}.
            </div>
            <div>
              {t({ en: 'Selected variation', fr: 'Variante sélectionnée' })}: <span className="font-mono">{modal.selectionCount}</span> {t({ en: 'positions', fr: 'positions' })}.
            </div>
            <div className="text-[var(--text)] opacity-90">
              <span className="font-medium text-[var(--text-h)]">FSRS</span> : {t({
                en: 'due positions + new positions every day (quota increases day by day). Algorithm',
                fr: 'positions dues + nouvelles positions chaque jour (quota qui augmente jour après jour). Algorithme',
              })}{' '}
              <span className="font-mono text-[11px]">ts-fsrs</span>.
            </div>
          </div>
          {!modal.hasSelection ? (
            <div className="mt-2 text-sm opacity-80">
              {t({ en: 'Choose a move in the list to train only this variation.', fr: "Choisissez un coup dans la liste pour entraîner seulement cette variante." })}
            </div>
          ) : null}
          {modal.fullCount === 0 ? (
            <div className="mt-2 text-sm opacity-80">{t({ en: 'No trainable position found.', fr: 'Aucune position entraînable trouvée.' })}</div>
          ) : null}

          <div className="mt-4 flex items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
            <span className="text-[var(--text-h)]">{t({ en: 'Train main line only (your color)', fr: 'Entraîner la ligne principale seulement (votre couleur)' })}</span>
            <button
              type="button"
              className={['toggle-switch', trainMainLineOnly ? 'is-on' : ''].join(' ')}
              role="switch"
              aria-checked={trainMainLineOnly}
              onClick={() => setTrainMainLineOnly((v) => !v)}
            >
              <span className="toggle-thumb" />
            </button>
          </div>
        </ModalFrame>
      ) : null}

      {modal?.kind === 'trainRandomConfig' ? (
        <ModalFrame
          title={t({ en: 'Random positions', fr: 'Positions aléatoires' })}
          onClose={() => setModal(null)}
          actions={
            <div className="flex gap-2">
              <button type="button" className="counter" onClick={() => setModal(null)}>
                {t({ en: 'Cancel', fr: 'Annuler' })}
              </button>
              <button
                type="button"
                className="counter"
                disabled={
                  (randomScopeSelected ? modal.selectionMaxCount : modal.maxCount) === 0 ||
                  randomCountDraft <= 0
                }
                onClick={() => {
                  const max = randomScopeSelected ? modal.selectionMaxCount : modal.maxCount
                  const n = Math.max(1, Math.min(randomCountDraft, max))
                  setModal(null)
                  void startRandomTrainRun({ count: n, scopeSelection: randomScopeSelected })
                }}
              >
                {t({ en: 'Start', fr: 'Démarrer' })}
              </button>
            </div>
          }
        >
          <div className="space-y-3 text-sm">
            <div>
              {t({ en: 'Number of positions (max', fr: 'Nombre de positions (max' })}{' '}
              <span className="font-mono">{randomScopeSelected ? modal.selectionMaxCount : modal.maxCount}</span>)
            </div>
            <input
              type="number"
              min={1}
              max={randomScopeSelected ? modal.selectionMaxCount : modal.maxCount}
              className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-mono"
              value={randomCountDraft}
              onChange={(e) => setRandomCountDraft(Number(e.target.value))}
            />

            <div className="flex items-center justify-between gap-3">
              <span className="text-[var(--text-h)]">{t({ en: 'Focus on selected variation', fr: 'Se concentrer sur la variante sélectionnée' })}</span>
              <button
                type="button"
                className={`toggle-switch ${randomScopeSelected ? 'is-on' : ''}`}
                role="switch"
                aria-checked={randomScopeSelected}
                disabled={!modal.hasSelection}
                onClick={() => {
                  if (!modal.hasSelection) return
                  setRandomScopeSelected((v) => !v)
                }}
                title={!modal.hasSelection ? t({ en: 'Choose a move in the list to enable.', fr: 'Choisissez un coup dans la liste pour activer.' }) : ''}
              >
                <span className="toggle-thumb" />
              </button>
            </div>
            {!modal.hasSelection ? (
              <div className="text-xs opacity-80">{t({ en: 'Choose a move in the list to enable this mode.', fr: 'Choisissez un coup dans la liste pour activer ce mode.' })}</div>
            ) : null}

            <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
              <span className="text-[var(--text-h)]">{t({ en: 'Train main line only (your color)', fr: 'Entraîner la ligne principale seulement (votre couleur)' })}</span>
              <button
                type="button"
                className={['toggle-switch', trainMainLineOnly ? 'is-on' : ''].join(' ')}
                role="switch"
                aria-checked={trainMainLineOnly}
                onClick={() => setTrainMainLineOnly((v) => !v)}
              >
                <span className="toggle-thumb" />
              </button>
            </div>
          </div>
        </ModalFrame>
      ) : null}

      {modal?.kind === 'confirmDeleteRepertoire' ? (
        <ModalFrame
          title={t({ en: 'Delete repertoire', fr: 'Supprimer le répertoire' })}
          onClose={() => setModal(null)}
          actions={
            <div className="flex gap-2">
              <button type="button" className="counter" onClick={() => setModal(null)}>
                {t({ en: 'Cancel', fr: 'Annuler' })}
              </button>
              <button
                type="button"
                className="counter"
                onClick={() => {
                  if (modal?.kind !== 'confirmDeleteRepertoire') return
                  const rep = modal.repertoire
                  setModal(null)
                  void (async () => {
                    setBusy(true)
                    setToast(null)
                    try {
                      await deleteRepertoire(rep.id)
                      const reps = await refreshRepertoireOverview()
                      if (activeRepertoireId === rep.id) {
                        setActiveRepertoireId(reps[0]?.id ?? null)
                        if (view === 'session') setView('repertoires')
                      }
                      if (shareTarget?.id === rep.id) setShareTarget(null)
                      if (renameTarget?.id === rep.id) setRenameTarget(null)
                    } catch {
                      setToast({ type: 'error', message: t({ en: 'Unable to delete this repertoire.', fr: 'Impossible de supprimer ce répertoire.' }) })
                    } finally {
                      setBusy(false)
                    }
                  })()
                }}
              >
                {t({ en: 'Delete', fr: 'Supprimer' })}
              </button>
            </div>
          }
        >
          <div className="text-sm">
            {t({ en: 'Delete permanently', fr: 'Supprimer définitivement' })}{' '}
            <span className="font-medium">{modal.repertoire.title}</span> {t({ en: 'and all its positions?', fr: 'et toutes ses positions ?' })}
          </div>
        </ModalFrame>
      ) : null}

      {modal?.kind === 'confirmDeleteMove' ? (
        <ModalFrame
          title={t({ en: 'Confirm delete', fr: 'Confirmer la suppression' })}
          onClose={() => setModal(null)}
          actions={
            <div className="flex gap-2">
              <button type="button" className="counter" onClick={() => setModal(null)}>
                {t({ en: 'Cancel', fr: 'Annuler' })}
              </button>
              <button
                type="button"
                className="counter"
                onClick={() => {
                  if (modal?.kind !== 'confirmDeleteMove') return
                  const move = modal.move
                  const rootMoveId = move.id
                  if (!activeRepertoireId || !rootMoveId) return
                  setModal(null)
                  void (async () => {
                    setBusy(true)
                    setToast(null)
                    try {
                      await deleteMoveSubtree({ repertoireId: activeRepertoireId, rootMoveId })
                      setPuzzleChoice(null)
                      await refreshAllMoves(activeRepertoireId)
                      await refreshRepertoireOverview()

                      const isInPath = path.some((m) => m.id === move.id)
                      if (isInPath) {
                        const nextPath = move.parentId == null ? [] : truncatePathToNodeId(move.parentId)
                        setPath(nextPath)
                        const nextNodeId = nextPath.length ? nextPath[nextPath.length - 1]!.id : null
                        setCurrentNodeId(nextNodeId)
                        await refreshChildren(activeRepertoireId, move.parentId)
                      } else {
                        await refreshChildren(activeRepertoireId, currentNodeId)
                      }
                    } catch {
                      setToast({ type: 'error', message: t({ en: 'Unable to delete this variation.', fr: 'Impossible de supprimer cette variante.' }) })
                    } finally {
                      setBusy(false)
                    }
                  })()
                }}
              >
                {t({ en: 'Delete', fr: 'Supprimer' })}
              </button>
            </div>
          }
        >
          <div className="text-sm">
            {t({ en: 'Delete', fr: 'Supprimer' })} <span className="font-mono">{modal.move.notation}</span>{' '}
            {t({ en: 'and all its sub-variation?', fr: 'et toute sa sous-variante ?' })}
          </div>
        </ModalFrame>
      ) : null}

      {renameTarget ? (
        <ModalFrame
          title={t({ en: 'Rename repertoire', fr: 'Renommer le répertoire' })}
          onClose={() => setRenameTarget(null)}
          actions={
            <div className="flex gap-2">
              <button type="button" className="counter" onClick={() => setRenameTarget(null)}>
                {t({ en: 'Cancel', fr: 'Annuler' })}
              </button>
              <button
                type="button"
                className="counter"
                disabled={!renameDraft.trim()}
                onClick={() => {
                  const nextTitle = renameDraft.trim().slice(0, 80)
                  if (!nextTitle || !renameTarget) return
                  const nextDescription = renameDescriptionDraft.trim().slice(0, 140)
                  void (async () => {
                    setBusy(true)
                    setToast(null)
                    try {
                      await updateRepertoireMetadata(renameTarget.id, {
                        title: nextTitle,
                        description: nextDescription || undefined,
                      })
                      await refreshRepertoireOverview()
                      if (activeRepertoireId === renameTarget.id) {
                        const rep = await getRepertoire(renameTarget.id)
                        setActiveRepertoire(rep ?? null)
                      }
                      setRenameTarget(null)
                    } catch {
                      setToast({ type: 'error', message: t({ en: 'Unable to rename repertoire.', fr: 'Impossible de renommer le répertoire.' }) })
                    } finally {
                      setBusy(false)
                    }
                  })()
                }}
              >
                {t({ en: 'Save', fr: 'Enregistrer' })}
              </button>
            </div>
          }
        >
          <label className="block text-sm text-[var(--text-h)]" htmlFor="rename-rep-title">
            {t({ en: 'Name', fr: 'Nom' })}
          </label>
          <input
            id="rename-rep-title"
            className="mt-2 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
            maxLength={80}
            autoFocus
          />
          <label className="mt-3 block text-sm text-[var(--text-h)]" htmlFor="rename-rep-description">
            {t({ en: 'Subtitle', fr: 'Sous-titre' })}
          </label>
          <input
            id="rename-rep-description"
            className="mt-2 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm italic"
            value={renameDescriptionDraft}
            onChange={(e) => setRenameDescriptionDraft(e.target.value)}
            maxLength={140}
            placeholder={t({ en: 'Optional short description', fr: 'Description courte optionnelle' })}
          />
        </ModalFrame>
      ) : null}

      {settingsOpen ? (
        <SettingsPopup
          fen={currentFen}
          flipBoard={flipBoard}
          showDests={showDests}
          showBoardAnnotations={showBoardAnnotations}
          showAnnotationsToggle
          animationSpeed={playbackSettings.animationSpeed}
          replayMoves={playbackSettings.replayMoves}
          soundOn={playbackSettings.soundOn}
          notificationsEnabled={activeRepertoire?.notificationsEnabled === true}
          notificationsSupported={notificationsSupported}
          onClose={() => setSettingsOpen(false)}
          onCopyFen={() => void navigator.clipboard.writeText(currentFen)}
          onToggleFlip={() => setFlipBoard((v) => !v)}
          onToggleDests={() => setShowDests((v) => !v)}
          onToggleAnnotations={() => setShowBoardAnnotations((v) => !v)}
          onChangeAnimationSpeed={(animationSpeed) => setPlaybackSettings((prev) => ({ ...prev, animationSpeed }))}
          onToggleReplayMoves={() => setPlaybackSettings((prev) => ({ ...prev, replayMoves: !prev.replayMoves }))}
          onToggleSound={() => setPlaybackSettings((prev) => ({ ...prev, soundOn: !prev.soundOn }))}
          onToggleNotifications={toggleRepertoireNotifications}
        />
      ) : null}

      {toast ? <AppToast toast={toast} onClose={closeToast} /> : null}

      <CreateRepertoireModal
        open={createRepertoireOpen}
        busy={busy}
        initialSide={createRepertoireSide}
        onClose={() => setCreateRepertoireOpen(false)}
        onSubmit={async (title, side, description) => {
          const ok = await handleCreate(title, side, description)
          if (ok) setView('session')
          return ok
        }}
      />
      <ImportRepertoireModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(id) => {
          void (async () => {
            await refreshRepertoireOverview()
            setActiveRepertoireId(id)
            setMode('build')
            setView('session')
            setImportOpen(false)
          })()
        }}
      />
      <ShareRepertoireModal
        open={shareTarget != null}
        repertoireId={shareTarget?.id ?? ''}
        repertoireTitle={shareTarget?.title ?? ''}
        onClose={() => setShareTarget(null)}
      />
    </div>
  )
}
