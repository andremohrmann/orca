import { getIndexedAllWorktrees } from '@/store/slices/worktrees/listing/worktree-catalog-index'
import { projectsHiddenHostsRevision } from '../../../../../shared/project/catalog/hidden-projects'
import { getIndexedRepoMap } from '@/store/repos/repository-catalog-index'
import type { AppState } from '@/store/types'
import type { RuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import {
  sidebarWorkspaceRowFilters,
  selectSidebarFilterState
} from '@/lib/workspace/sidebar-visibility/sidebar-filter-actions'
import { buildDesktopWorkspaceRowFactReader } from '@/lib/workspace/sidebar-visibility/desktop-workspace-row-facts'
import { buildVisibleWorktreeOptionsFromState } from '@/lib/workspace/sidebar-visibility/visible-worktree-options-from-state'
import { filterWorkspaceRows } from '../../../../../shared/workspace-view/workspace-row-filters'
import { filterFolderWorkspacesForVisibleHosts } from '../../../../../shared/sidebar-list/hosts/host-filtering'
import { filterFolderWorkspacesFromOtherDevices } from '../../../../../shared/workspace-view/workspace-creator-visibility'
import { getFolderWorkspaceWorktree } from '../../../../../shared/folder-workspaces/folder-workspace-worktree'
import {
  toRuntimeExecutionHostId,
  toSshExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import {
  isRemoteRuntimePtyId,
  parseRemoteRuntimePtyId
} from '../../../../../shared/remote-runtime/remote-runtime-pty-id'
import { parseAppSshPtyId } from '../../../../../shared/remote-runtime/ssh/ssh-pty-id'
import type { ActiveDashboardWorkspace } from '@/store/slices/agent-status/projection/dashboard-snapshot-workspaces'
import type { DashboardCard } from '../../../../../shared/agent-status/presentation/dashboard-snapshot'

export type DashboardLiveViewVisibility = (
  workspace: ActiveDashboardWorkspace,
  card: DashboardCard
) => boolean

export function createDashboardLiveViewVisibilitySelector() {
  let inputs: readonly unknown[] = []
  let visibility: DashboardLiveViewVisibility
  return (state: AppState, statuses: RuntimeStatuses): DashboardLiveViewVisibility => {
    const selection = selectSidebarFilterState(state)
    const sleeping = !selection.showSleepingWorkspaces
    const folders = selectFolderWorkspaces(state)
    const worktrees = selectWorktreesByRepo(state)
    const next = [
      worktrees,
      selection,
      state.repos,
      projectsHiddenHostsRevision(),
      folders,
      state.projectGroups,
      state.settings,
      selection.hideWorkspacesFromOtherDevices && state.runtimeEnvironments,
      selection.hideWorkspacesFromOtherDevices && statuses,
      sleeping && state.tabsByWorktree,
      sleeping && state.ptyIdsByTabId,
      sleeping && state.browserTabsByWorktree,
      sleeping && state.unifiedTabsByWorktree,
      sleeping && state.structuredChatSleptAtByPaneKey,
      sleeping && state.agentStatusEpoch
    ]
    if (inputs.length && next.every((value, i) => value === inputs[i])) {
      return visibility
    }
    const filters = sidebarWorkspaceRowFilters(selection)
    const options = buildVisibleWorktreeOptionsFromState(
      state,
      statuses,
      getIndexedRepoMap(state.repos)
    )
    const visibleWorktrees = new Set(
      filterWorkspaceRows(
        getIndexedAllWorktrees(worktrees),
        filters,
        buildDesktopWorkspaceRowFactReader(options)
      )
    )
    const hosts = filters.visibleHostIds && new Set(filters.visibleHostIds)
    const hostFolders = filterFolderWorkspacesForVisibleHosts(
      folders,
      state.projectGroups,
      hosts,
      options.defaultHostId
    )
    const visibleFolders = new Set(
      (selection.hideWorkspacesFromOtherDevices
        ? filterFolderWorkspacesFromOtherDevices(hostFolders, options.pairedDeviceIdsByEnvironment)
        : hostFolders
      ).map((folder) => getFolderWorkspaceWorktree(folder))
    )
    visibility = (workspace, card) => {
      const workspaceVisible = workspace.repo
        ? visibleWorktrees.has(workspace.worktree)
        : visibleFolders.has(workspace.worktree)
      if (!workspaceVisible || !hosts || !card.ptyId) {
        return workspaceVisible
      }
      if (isRemoteRuntimePtyId(card.ptyId)) {
        const owner = parseRemoteRuntimePtyId(card.ptyId)?.environmentId
        return Boolean(owner && hosts.has(toRuntimeExecutionHostId(owner)))
      }
      const ssh = parseAppSshPtyId(card.ptyId)
      return !ssh || hosts.has(toSshExecutionHostId(ssh.connectionId))
    }
    inputs = next
    return visibility
  }
}
