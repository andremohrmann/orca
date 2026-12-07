import { createContext, useEffect, useState, type ReactNode } from 'react'
import {
  normalizeAgentDashboardView,
  type AgentDashboardView
} from '../../../../shared/agent-dashboard-view'

export const DashboardPopoutViewContext = createContext<AgentDashboardView | null>(null)

export function DashboardPopoutViewProvider({
  requestedView,
  children
}: {
  requestedView: string | null
  children: ReactNode
}): React.JSX.Element {
  const [view, setView] = useState(() => normalizeAgentDashboardView(requestedView))
  useEffect(() => window.api.dashboard?.onViewRequested?.(setView), [])
  return (
    <DashboardPopoutViewContext.Provider value={view}>
      {children}
    </DashboardPopoutViewContext.Provider>
  )
}
