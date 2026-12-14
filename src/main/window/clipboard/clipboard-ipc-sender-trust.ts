import type { IpcMainInvokeEvent } from 'electron'
import { isFullTrustRendererSender } from '../../ipc/renderer-requests/main-renderer-sender-trust'
import { senderIs } from '../app-window-registry'

export function isTrustedClipboardSender(event: IpcMainInvokeEvent): boolean {
  return isFullTrustRendererSender(event.sender)
}

export function assertTrustedClipboardSender(event: IpcMainInvokeEvent): void {
  if (!isTrustedClipboardSender(event)) {
    throw new Error('Unauthorized clipboard IPC sender')
  }
}

export function assertTrustedClipboardTextSender(event: IpcMainInvokeEvent): void {
  // Dashboard popouts need text clipboard authority only; never extend it to images, files or remote operations.
  if (!isTrustedClipboardSender(event) && !senderIs(event.sender, 'dashboard')) {
    throw new Error('Unauthorized clipboard IPC sender')
  }
}

export function assertTrustedClipboardImagePasteSender(
  event: IpcMainInvokeEvent,
  args: unknown
): void {
  if (isTrustedClipboardSender(event)) {
    return
  }
  // Popouts may stage terminal images, but cannot name files or write chat attachments/drafts.
  const terminalTargetOnly =
    args === undefined ||
    (args !== null &&
      typeof args === 'object' &&
      !Array.isArray(args) &&
      Object.entries(args).every(
        ([key, value]) =>
          (key === 'connectionId' || key === 'runtimeEnvironmentId') &&
          (value == null || (typeof value === 'string' && value.length <= 4096))
      ))
  if (!senderIs(event.sender, 'dashboard') || !terminalTargetOnly) {
    throw new Error('Unauthorized clipboard IPC sender')
  }
}
