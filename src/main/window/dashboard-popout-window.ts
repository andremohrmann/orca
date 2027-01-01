import { translateMain } from '../i18n/main-i18n'
import type { BrowserWindow, WebContents } from 'electron'
import type { NativeSettingsProjection } from '../core-desktop/native-settings-projection'
import { sendToMainWindow } from './app-window-routing'
import type { KeybindingOverrides } from '#shared/keybindings/types'
import { openAppWindow } from './app-window-factory'
import { appWindowOfKind } from './app-window-registry'

import {
  resolveDashboardPopoutBounds,
  installDashboardPopoutBoundsPersistence
} from './dashboard-popout-bounds'
import { isBackgroundLaunch } from './activation/foreground-activation-policy'
import {
  normalizeAgentDashboardView,
  type AgentDashboardView
} from '../../shared/agent-dashboard-view'
import {
  getDashboardPopoutOpacityState,
  persistDashboardPopoutOpacity
} from './dashboard-popout-opacity-state'
import type { DashboardPopoutOpacityState } from '../../shared/dashboard-popout-opacity'
import { zoomCompanionWindow } from './companion-window-zoom'
import type { UIZoomDirection } from '../../shared/app-lifecycle/windows/ui-zoom-level'

type DashboardPopoutOptions = { getKeybindings?: () => KeybindingOverrides | undefined }

export function getDashboardPopoutWindow(): BrowserWindow | null {
  return appWindowOfKind('dashboard')
}

export function isDashboardPopoutRenderer(sender: WebContents): boolean {
  return getDashboardPopoutWindow()?.webContents === sender
}

export { getDashboardPopoutOpacityState } from './dashboard-popout-opacity-state'

export function setDashboardPopoutOpacity(
  nativeSettings: NativeSettingsProjection,
  requestedOpacity: number
): DashboardPopoutOpacityState {
  return persistDashboardPopoutOpacity(nativeSettings, requestedOpacity, getDashboardPopoutWindow())
}

/** Zoom the focused popout; return false so menu actions can fall back to the main window. */
export function zoomDashboardPopoutIfFocused(direction: UIZoomDirection): boolean {
  const popout = getDashboardPopoutWindow()
  if (!popout || !popout.isFocused()) {
    return false
  }
  zoomCompanionWindow(popout, direction)
  return true
}

// In-process listeners (the dashboard relay clears its cached snapshot on close).
const popoutOpenListeners = new Set<(open: boolean) => void>()

/** Subscribe to pop-out open/close transitions in the main process. */
export function onDashboardPopoutOpenChanged(listener: (open: boolean) => void): () => void {
  popoutOpenListeners.add(listener)
  return () => popoutOpenListeners.delete(listener)
}

// The main renderer publishes snapshots only while open; notify its exact trusted window before local listeners.
function broadcastPopoutOpenChanged(open: boolean): void {
  sendToMainWindow('dashboard:popoutOpenChanged', open)
  for (const listener of popoutOpenListeners) {
    listener(open)
  }
}

const dashboardTitle = (): string =>
  translateMain('native.dialog.dashboardTitle', 'Orca Agent Dashboard')

/** Reuse a native-framed companion window with the main preload and its own popout.html renderer. */
export function createOrFocusDashboardPopout(
  nativeSettings: NativeSettingsProjection | null,
  viewOrOptions?: AgentDashboardView | DashboardPopoutOptions,
  options: DashboardPopoutOptions = {}
): BrowserWindow {
  const view = typeof viewOrOptions === 'string' ? viewOrOptions : undefined
  const existing = appWindowOfKind('dashboard')
  const window = openAppWindow({
    kind: 'dashboard',
    html: 'popout.html',
    search: new URLSearchParams({
      view:
        view ??
        normalizeAgentDashboardView(
          nativeSettings?.getSettings().experimentalAgentDashboardDefaultView
        )
    }).toString(),
    partition: 'orca-dashboard-popout',
    restore: 'own',
    title: dashboardTitle,
    size: { width: 960, height: 720, minWidth: 480, minHeight: 360 },
    initialBounds: resolveDashboardPopoutBounds(nativeSettings, 480, 360),
    nativeSettings,
    getKeybindings: (typeof viewOrOptions === 'object' ? viewOrOptions : options).getKeybindings,
    routeMacAppPaste: true,
    onOpened: (opened) => {
      installDashboardPopoutBoundsPersistence(opened, nativeSettings, 480, 360)
      const opacity = getDashboardPopoutOpacityState(nativeSettings)
      if (opacity.supported && opacity.opacity !== 1) {
        opened.setOpacity(opacity.opacity)
      }
      let lastLevel = nativeSettings?.getUI().uiZoomLevel ?? 0
      const unsubscribe = nativeSettings?.onUIChanged((ui) => {
        const level = ui.uiZoomLevel ?? 0
        if (level !== lastLevel && !opened.isDestroyed()) {
          opened.webContents.setZoomLevel(level)
        }
        lastLevel = level
      })
      opened.once('closed', () => unsubscribe?.())
      opened.webContents.ipc.on('dashboard:lostPreviewInput', (event, id: unknown) => {
        if (
          event.senderFrame === opened.webContents.mainFrame &&
          typeof id === 'string' &&
          id.length <= 4096
        ) {
          sendToMainWindow('dashboard:lostPreviewInput', id)
        }
      })
      broadcastPopoutOpenChanged(true)
    },
    onClosed: () => broadcastPopoutOpenChanged(false)
  })
  if (!existing && !isBackgroundLaunch()) {
    window.once('ready-to-show', () => {
      if (!window.isDestroyed()) {
        window.maximize()
      }
    })
  }
  if (existing) {
    if (!isBackgroundLaunch()) {
      window.maximize()
    }
    if (view) {
      window.webContents.send('dashboard:viewRequested', view)
    }
  }
  return window
}

/** Close with the owning main window so the dashboard cannot become orphaned. */
export function closeDashboardPopout(): void {
  appWindowOfKind('dashboard')?.close()
}
