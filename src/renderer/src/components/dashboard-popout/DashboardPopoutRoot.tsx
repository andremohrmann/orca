import { AgentDashboardSettingsMenu } from '../dashboard/settings/AgentDashboardSettingsMenu'
import { useEffect, useState } from 'react'
import { useAppMenuPaste } from '@/hooks/clipboard/menu/useAppMenuPaste'
import { useAppMenuSelectionActions } from '@/hooks/app-commands/useAppMenuSelectionActions'
import { AgentKanbanBoard } from '../dashboard/board/AgentKanbanBoard'
import { useDashboardSnapshot } from './snapshot/useDashboardSnapshot'
import { DashboardPopoutOpacityControl } from './DashboardPopoutOpacityControl'
import {
  normalizeAgentDashboardView,
  type AgentDashboardView
} from '../../../../shared/agent-dashboard-view'
import { useAgentDashboardTelemetry } from '../dashboard/board/use-agent-dashboard-telemetry'
import { useDashboardPopoutCloseShortcut } from './use-dashboard-popout-close-shortcut'

type DashboardPopoutRootProps = {
  /** The layout requested via popout.html?view=<name>. */
  view?: string | null
}

/**
 * Root of the pop-out dashboard window. Subscribes to the live snapshot relayed
 * from the main window and renders the requested layout.
 */
export function DashboardPopoutRoot(_props: DashboardPopoutRootProps): React.JSX.Element {
  // Why: this window has no App shell, so nothing else would translate the
  // Edit-menu IPC into the ownership events the terminal preview claims.
  useAppMenuPaste()
  useAppMenuSelectionActions()
  useDashboardPopoutCloseShortcut()
  useAgentDashboardTelemetry('popout')
  const snapshot = useDashboardSnapshot()
  const [view, setView] = useState<AgentDashboardView>(() =>
    normalizeAgentDashboardView(_props.view)
  )
  useEffect(() => window.api.dashboard?.onViewRequested?.(setView), [])
  return (
    <AgentKanbanBoard
      key={view}
      snapshot={snapshot}
      initialView={view}
      headerActions={
        <>
          <DashboardPopoutOpacityControl />
          <AgentDashboardSettingsMenu />
        </>
      }
    />
  )
}
