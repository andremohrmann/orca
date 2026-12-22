import type { Terminal } from '@xterm/xterm'
import type { TerminalPreviewApi } from '../../../../../../preload/api/window-ui/dashboard-api'
import { clampTerminalViewport } from '../../../../../../shared/terminal/viewport/terminal-viewport'
import { isRemoteRuntimePtyId } from '../../../../../../shared/remote-runtime/remote-runtime-pty-id'
import { readTerminalStableCellSize } from '@/lib/pane-manager/terminal-fit/read-terminal-stable-cell-size'
import { remotePreviewProtectsPhoneFit } from '../transport/remote-runtime-terminal-preview-api'

import { terminalPreviewApiFor } from '../transport/terminal-preview-api'

const FIT_REQUEST_DEBOUNCE_MS = 200
/**
 * Negotiates the PTY grid for the popout terminal dialog: measures the live
 * terminal's cell size, computes the grid the dialog box can hold, and asks
 * main to claim it (remote-desktop viewer machinery — the main-window pane
 * parks at the claimed grid and reclaims its own geometry once the claim is
 * released). Routine requests are keyed by target dims to avoid a resize
 * tug-of-war; explicit activation can reclaim an unchanged grid.
 */
export function createPreviewGridClaim(args: {
  ptyId: string
  container: HTMLElement
  getTerminal: () => Terminal | null
  isActive?: () => boolean
  onFitApplied?: () => void
  transport?: Pick<TerminalPreviewApi, 'fit' | 'releaseFit'>
}): {
  requestNow: () => void
  reclaim: () => void
  reset: () => void
  release: () => void
  schedule: () => void
  dispose: () => void
} {
  let lastRequestedFit: string | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let disposed = false
  let generation = 0
  let releaseInFlight: Promise<void> | null = null
  const transport = args.transport ?? terminalPreviewApiFor(args.ptyId)

  const request = (): void => {
    const terminal = args.getTerminal()
    if (disposed || args.isActive?.() === false || !terminal) {
      return
    }
    const screen = args.container.querySelector<HTMLElement>('.xterm-screen')
    const box = args.container.parentElement
    if (!screen || !box) {
      return
    }
    // On older hosts even a one-column rounding change can cause a new claim that ends phone fit.
    const cell =
      !isRemoteRuntimePtyId(args.ptyId) || remotePreviewProtectsPhoneFit(args.ptyId)
        ? readTerminalStableCellSize(terminal)
        : null
    const cellWidth = cell?.width ?? screen.offsetWidth / Math.max(1, terminal.cols)
    const cellHeight = cell?.height ?? screen.offsetHeight / Math.max(1, terminal.rows)
    if (
      !Number.isFinite(cellWidth) ||
      !Number.isFinite(cellHeight) ||
      cellWidth <= 0 ||
      cellHeight <= 0 ||
      box.clientWidth <= 0 ||
      box.clientHeight <= 0
    ) {
      return
    }
    const { cols, rows } = clampTerminalViewport(
      Math.floor(box.clientWidth / cellWidth),
      Math.floor(box.clientHeight / cellHeight)
    )
    const fitKey = `${cols}x${rows}`
    if (fitKey === lastRequestedFit) {
      return
    }
    lastRequestedFit = fitKey
    const requestGeneration = ++generation
    // The resize triggers a main-side resync push; the reconnect snapshot
    // carries the new grid. If the claim didn't land (a phone owns the size),
    // the dialog's scaled fallback rendering stays correct as-is.
    void transport
      .fit(args.ptyId, cols, rows)
      .then((applied) => {
        if (!applied && generation === requestGeneration) {
          lastRequestedFit = null
        }
        if (applied && !disposed && generation === requestGeneration) {
          args.onFitApplied?.()
        }
      })
      .catch(() => undefined)
  }

  const schedule = (): void => {
    if (disposed || args.isActive?.() === false) {
      return
    }
    if (timer) {
      clearTimeout(timer)
    }
    timer = setTimeout(() => {
      timer = null
      request()
    }, FIT_REQUEST_DEBOUNCE_MS)
  }

  return {
    requestNow: request,
    reclaim: (): void => {
      lastRequestedFit = null
      const pendingRelease = releaseInFlight
      if (pendingRelease) {
        void pendingRelease.then(request)
      } else {
        request()
      }
    },
    release: (): void => {
      if (disposed) {
        return
      }
      generation++
      lastRequestedFit = null
      if (timer) {
        clearTimeout(timer)
        timer = null
      }
      const pendingRelease = transport.releaseFit(args.ptyId).catch(() => undefined)
      releaseInFlight = pendingRelease
      void pendingRelease.then(() => {
        if (releaseInFlight === pendingRelease) {
          releaseInFlight = null
        }
      })
    },
    schedule,
    reset: () => {
      lastRequestedFit = null
      if (timer) {
        clearTimeout(timer)
        timer = null
      }
    },
    dispose: (): void => {
      disposed = true
      if (timer) {
        clearTimeout(timer)
        timer = null
      }
    }
  }
}
