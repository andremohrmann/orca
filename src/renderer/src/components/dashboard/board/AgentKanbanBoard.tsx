import { toComposedSearchQuery } from '../../../../../shared/quick-open/quick-open-path-search'
import { createDashboardBoardProjection } from './agent-board-projection'
import { dashboardCardIndex } from '../snapshot/dashboard-card-changes'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Columns3, Grid2X2, XIcon } from 'lucide-react'
import {
  DASHBOARD_BUCKET_ORDER,
  type DashboardCard,
  type DashboardRevealAgentArgs as AgentRevealArgs,
  type DashboardAssignWorkspaceStatusArgs,
  type DashboardRenameWorkspaceArgs,
  type DashboardSnapshot
} from '../../../../../shared/agent-status/presentation/dashboard-snapshot'
import type { AgentDashboardView } from '../../../../../shared/agent-dashboard-view'
import type { AgentSubjectReadIntent } from '@/attention/agent-subject-read-actions'
import { cn } from '@/lib/class-names'
import { getShortcutPlatform } from '@/lib/keyboard/shortcut-platform'
import { keyTokenFromInput } from '../../../../../shared/keybindings/input-key-identities'
import { Badge } from '@/components/ui/badge'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { TooltipProvider } from '@/components/ui/tooltip'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import { AgentKanbanColumn } from '../../dashboard-popout/AgentKanbanColumn'
import { AgentDashboardToolbar } from './AgentDashboardToolbar'
import { AgentTerminalDialog } from '../terminal-preview/AgentTerminalDialog'
import {
  EMPTY_DASHBOARD_FILTERS,
  matchesDashboardCard,
  type DashboardFilters
} from './agent-board-filtering'
import './agent-board-transitions.css'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { AgentLiveGrid } from '../../dashboard-popout/AgentLiveGrid'
import { DashboardUsageBar } from '../../dashboard-popout/DashboardUsageBar'
import type { WorkspaceStatus } from '../../../../../shared/worktree/types'

/** Relay acknowledgments to the main renderer; optional calls tolerate dev-HMR preload skew until restart. */
function ackAgentViaPopoutRelay(paneKey: string, intent: AgentSubjectReadIntent): void {
  void window.api.dashboard.ackAgent?.(paneKey, intent)
}

/** Reveal via main-window IPC; optional calls tolerate the same dev-HMR preload skew as acknowledgments. */
function revealAgentViaPopoutRelay(args: AgentRevealArgs): void {
  void window.api.dashboard.revealAgent?.(args)
}

function assignWorkspaceStatusViaPopoutRelay(args: DashboardAssignWorkspaceStatusArgs): void {
  void window.api.dashboard.assignWorkspaceStatus?.(args)
}

function renameWorkspaceViaPopoutRelay(args: DashboardRenameWorkspaceArgs): void {
  void window.api.dashboard.renameWorkspace?.(args)
}

type AgentKanbanBoardProps = {
  snapshot: DashboardSnapshot
  initialView?: AgentDashboardView
  /** Sizing for the outermost container. The pop-out fills the window
   *  (h-screen w-screen); the in-window drawer fills its host (h-full w-full). */
  containerClassName?: string
  /** Default to the pop-out IPC relay; in-window hosts acknowledge directly in the store. */
  onAckAgent?: (paneKey: string, intent: AgentSubjectReadIntent) => void
  /** Default to the pop-out IPC relay; in-window hosts activate locally and close their overlay. */
  onRevealAgent?: (args: AgentRevealArgs) => void
  onAssignWorkspaceStatus?: (args: DashboardAssignWorkspaceStatusArgs) => void
  onRenameWorkspace?: (args: DashboardRenameWorkspaceArgs) => void
  /** When provided, renders a close control in the header (in-window mode). The
   *  pop-out relies on its native window controls, so it omits this. */
  /** Workspace of the agent open in the dialog; null once it closes or the board unmounts. */
  onDialogWorktreeChange?: (worktreeId: string | null) => void
  /** In-window hosts provide a close control; pop-outs use native window controls. */
  onClose?: () => void
  onBrowserForeground?: () => void
  /** Board settings controls; the pop-out's store writes them through settings IPC. */
  headerActions?: React.ReactNode
}

/** Share snapshot-fed status columns across pop-out and in-window hosts with injected routing and sizing. */
export function AgentKanbanBoard({
  snapshot,
  initialView = 'board',
  containerClassName = 'h-screen w-screen',
  onAckAgent = ackAgentViaPopoutRelay,
  onRevealAgent = revealAgentViaPopoutRelay,
  onDialogWorktreeChange,
  onClose,
  onBrowserForeground,
  headerActions,
  onAssignWorkspaceStatus = assignWorkspaceStatusViaPopoutRelay,
  onRenameWorkspace = renameWorkspaceViaPopoutRelay
}: AgentKanbanBoardProps): React.JSX.Element {
  const t = useTranslate()
  const [view, setView] = useState(initialView)
  const visibleBuckets = useMemo(
    () =>
      DASHBOARD_BUCKET_ORDER.filter((bucket) => bucket !== 'idle' || snapshot.showIdle === true),
    [snapshot.showIdle]
  )
  const [query, setQuery] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)
  const [filters, setFilters] = useState<DashboardFilters>(EMPTY_DASHBOARD_FILTERS)
  const [projectBoard] = useState(createDashboardBoardProjection)
  const { lanes, visibleCards, hasRelativeTimestamps } = projectBoard(
    snapshot.cards,
    snapshot.showIdle === true,
    query,
    filters
  )
  const liveCards = useMemo(
    () => snapshot.cards.filter((card) => !card.hiddenFromLiveView),
    [snapshot.cards]
  )
  const filteredCards = useMemo(() => {
    const searchQuery = toComposedSearchQuery(query.trim())
    return (view === 'live' ? liveCards : visibleCards).filter((card) =>
      matchesDashboardCard(card, searchQuery, filters)
    )
  }, [view, liveCards, visibleCards, query, filters])
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!hasRelativeTimestamps) {
      return
    }
    return installWindowVisibilityInterval({
      run: () => setNow(Date.now()),
      intervalMs: 30_000
    })
  }, [hasRelativeTimestamps])

  useEffect(() => {
    const handleSearchShortcut = (event: KeyboardEvent): void => {
      const platform = getShortcutPlatform()
      const usesPlatformModifier = platform === 'darwin' ? event.metaKey : event.ctrlKey
      if (!usesPlatformModifier || event.altKey || keyTokenFromInput(event, platform) !== 'K') {
        return
      }
      if (
        event.target instanceof Element &&
        event.target.closest('input, textarea, [contenteditable="true"], .xterm')
      ) {
        return
      }
      event.preventDefault()
      searchInputRef.current?.focus()
    }
    document.addEventListener('keydown', handleSearchShortcut)
    return () => document.removeEventListener('keydown', handleSearchShortcut)
  }, [])

  // Resolve open dialogs by paneKey across bucket moves; retain vanished cards until dismissal but clear routing because PTY IDs can be reused.
  const [openedCard, setOpenedCard] = useState<DashboardCard | null>(null)
  const dialogCard = useMemo(() => {
    if (!openedCard) {
      return null
    }
    return (
      snapshot.cards[dashboardCardIndex(snapshot.cards, openedCard.paneKey)] ?? {
        ...openedCard,
        ptyId: null,
        leafId: null
      }
    )
  }, [snapshot.cards, openedCard])
  const dialogWorktreeId = openedCard?.worktreeId ?? null
  useEffect(() => {
    if (dialogWorktreeId === null) {
      return
    }
    onDialogWorktreeChange?.(dialogWorktreeId)
    return () => onDialogWorktreeChange?.(null)
  }, [dialogWorktreeId, onDialogWorktreeChange])
  const handleDialogOpenChange = useCallback((open: boolean) => {
    if (!open) {
      setOpenedCard(null)
    }
  }, [])
  const handleViewChange = useCallback(
    (nextView: AgentDashboardView) => {
      if (nextView === view) {
        return
      }
      setOpenedCard(null)
      setView(nextView)
    },
    [view]
  )

  // Seen-state is the app-wide ack map (same signal as the sidebar's bold/mute
  // rows): opening a dialog acks the agent, and the next snapshot comes back
  // with unseen=false.
  const handleOpenTerminal = useCallback(
    (card: DashboardCard) => {
      onAckAgent(card.paneKey, 'explicit')
      setOpenedCard(card)
    },
    [onAckAgent]
  )
  const handleAssignWorkspaceStatus = useCallback(
    (worktreeId: string, status: WorkspaceStatus) => {
      onAssignWorkspaceStatus({ worktreeId, status })
    },
    [onAssignWorkspaceStatus]
  )
  const handleRenameWorkspace = useCallback(
    (worktreeId: string, displayName: string) => {
      onRenameWorkspace({ worktreeId, displayName })
    },
    [onRenameWorkspace]
  )
  // Watching the open dialog counts as seeing state changes as they happen â€”
  // without this, an agent finishing while you watch would re-flag its card.
  useEffect(() => {
    if (dialogCard?.unseen) {
      onAckAgent(dialogCard.paneKey, 'view')
    }
  }, [dialogCard?.paneKey, dialogCard?.unseen, onAckAgent])

  return (
    // Pop-outs have no app provider; supply the card tooltip provider in either host.
    <TooltipProvider>
      <div
        className={cn('relative flex flex-col bg-background text-foreground', containerClassName)}
      >
        <div className="@container flex shrink-0 items-center gap-2 border-b border-border px-4 py-2.5">
          <h1 className="text-[13px] font-semibold">{t('dashboardPopout.title', 'Agents')}</h1>
          <span className="text-[11px] text-muted-foreground">
            {t('dashboardPopout.total', '{{count}} total', {
              count: view === 'live' ? liveCards.length : visibleCards.length
            })}
          </span>
          <div
            className="flex items-center gap-0.5 rounded-md border border-border p-0.5"
            role="group"
            aria-label={t('dashboardPopout.view.label', 'Dashboard view')}
          >
            <Button
              type="button"
              variant="ghost"
              size="xs"
              aria-pressed={view === 'board'}
              className={cn('h-6 gap-1 px-2', view === 'board' && 'bg-accent')}
              onClick={() => handleViewChange('board')}
            >
              <Columns3 className="size-3" />
              {t('dashboardPopout.view.board', 'Dashboard')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              aria-pressed={view === 'live'}
              className={cn('h-6 gap-1 px-2', view === 'live' && 'bg-accent')}
              onClick={() => handleViewChange('live')}
            >
              <Grid2X2 className="size-3" />
              {t('dashboardPopout.view.live', 'Live view')}
            </Button>
          </div>
          {onClose ? (
            <Badge variant="compactMuted" className="min-w-0 shrink @max-sm:hidden">
              <span className="truncate">
                {t('dashboardPopout.overWorkspace', 'Over your workspace')}
              </span>
            </Badge>
          ) : null}
          {headerActions || onClose ? (
            <div className="ml-auto flex shrink-0 items-center gap-1">
              {onClose ? (
                <span className="mr-1 flex items-center gap-1 text-2xs text-muted-foreground @max-sm:hidden">
                  <ShortcutKeyCombo keys={['Esc']} size="compact" />
                  {t('dashboardPopout.escClose', 'Close')}
                </span>
              ) : null}
              {headerActions}
              {onClose ? (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t('dashboardPopout.close', 'Close dashboard')}
                  className="rounded-sm p-1 text-muted-foreground opacity-70 transition-opacity hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <XIcon className="size-4" />
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        {view === 'board' ? (
          <>
            <AgentDashboardToolbar
              cards={visibleCards}
              filterOptions={snapshot.filterOptions}
              filteredCount={filteredCards.length}
              query={query}
              onQueryChange={setQuery}
              filters={filters}
              onFiltersChange={setFilters}
              searchInputRef={searchInputRef}
            />
            <div className="scrollbar-sleek flex min-h-0 flex-1 overflow-x-auto p-3">
              {/* Auto margins center the capped board and collapse during horizontal overflow. */}
              <div className="mx-auto flex w-full max-w-[1280px] gap-3">
                {visibleBuckets.map((bucket) => (
                  <AgentKanbanColumn
                    key={bucket}
                    bucket={bucket}
                    cards={snapshot.cards}
                    lane={lanes[bucket]}
                    repoIconsByRepoId={snapshot.repoIconsByRepoId}
                    now={now}
                    dialogPaneKey={openedCard?.paneKey ?? null}
                    onOpenTerminal={handleOpenTerminal}
                    onAssignWorkspaceStatus={handleAssignWorkspaceStatus}
                    statusOptions={snapshot.filterOptions?.workspaceStatuses}
                  />
                ))}
              </div>
            </div>
          </>
        ) : (
          <>
            <AgentDashboardToolbar
              cards={liveCards}
              filteredCount={filteredCards.length}
              query={query}
              onQueryChange={setQuery}
              filters={filters}
              onFiltersChange={setFilters}
              searchInputRef={searchInputRef}
            />
            <AgentLiveGrid
              cards={filteredCards}
              repoIconsByRepoId={snapshot.repoIconsByRepoId}
              onOpenTerminal={handleOpenTerminal}
              onRevealAgent={onRevealAgent}
              onAssignWorkspaceStatus={handleAssignWorkspaceStatus}
              onRenameWorkspace={handleRenameWorkspace}
              statusOptions={snapshot.filterOptions?.workspaceStatuses}
            />
          </>
        )}
        <AgentTerminalDialog
          card={view === 'live' && dialogCard?.hiddenFromLiveView ? null : dialogCard}
          onOpenChange={handleDialogOpenChange}
          onReveal={onRevealAgent}
          onBrowserForeground={onBrowserForeground}
        />
        <DashboardUsageBar usage={snapshot.usage} />
      </div>
    </TooltipProvider>
  )
}
