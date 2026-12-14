import { EventEmitter } from 'node:events'
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron'
import { expect, test } from 'vitest'
import { registerAppWindow } from '../app-window-registry'
import {
  assertTrustedClipboardImagePasteSender,
  assertTrustedClipboardSender
} from './clipboard-ipc-sender-trust'

function sender(id: number): IpcMainInvokeEvent {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the registry and sender guards use only these WebContents methods.
  return {
    sender: Object.assign(new EventEmitter(), {
      id,
      isDestroyed: () => false,
      getType: () => 'window',
      getURL: () => ''
    })
  } as unknown as IpcMainInvokeEvent
}

function asWindow(event: IpcMainInvokeEvent): BrowserWindow {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: window registration uses the supplied emitter, WebContents and liveness check.
  return Object.assign(new EventEmitter(), {
    webContents: event.sender,
    isDestroyed: () => false
  }) as unknown as BrowserWindow
}

test('only the registered popout gains terminal image staging, never general clipboard authority', () => {
  const main = sender(1)
  const liveView = sender(2)
  const other = sender(3)
  const mainWindow = asWindow(main)
  registerAppWindow(mainWindow, { kind: 'main', restore: 'own' })
  const dashboard = asWindow(liveView)
  registerAppWindow(dashboard, { kind: 'dashboard', restore: 'own' })

  for (const target of [
    undefined,
    {},
    { connectionId: null, runtimeEnvironmentId: null },
    { connectionId: 'ssh-host', runtimeEnvironmentId: 'paired-host' }
  ]) {
    expect(() => assertTrustedClipboardImagePasteSender(liveView, target)).not.toThrow()
    expect(() => assertTrustedClipboardImagePasteSender(other, target)).toThrow('Unauthorized')
  }
  for (const target of [
    null,
    [],
    'invalid',
    { fileName: '../image.png' },
    { forNativeChatDraft: true },
    { forStructuredChat: true },
    { agentSessionAttachment: { sessionId: 'another-session' } },
    { runtimeEnvironmentId: {} },
    { connectionId: 'x'.repeat(4097) }
  ]) {
    expect(() => assertTrustedClipboardImagePasteSender(liveView, target)).toThrow('Unauthorized')
  }
  expect(() => assertTrustedClipboardSender(liveView)).toThrow('Unauthorized')
  expect(() => assertTrustedClipboardSender(other)).toThrow('Unauthorized')
  expect(() => assertTrustedClipboardSender(main)).not.toThrow()
  expect(() =>
    assertTrustedClipboardImagePasteSender(main, { forNativeChatDraft: true })
  ).not.toThrow()

  dashboard.emit('closed')
  mainWindow.emit('closed')
  expect(() => assertTrustedClipboardImagePasteSender(liveView, undefined)).toThrow('Unauthorized')
})
