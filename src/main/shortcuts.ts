import { globalShortcut } from 'electron'
import type { HotkeyId, HotkeyState } from '@shared/types'
import { logWarn } from './logger'

type HotkeyCallback = () => void

interface Registration {
  accelerator: string
  callback: HotkeyCallback
}

export class HotkeyManager {
  private registrations = new Map<HotkeyId, Registration>()
  private active = new Map<HotkeyId, string>()

  register(id: HotkeyId, accelerator: string, callback: HotkeyCallback): HotkeyState {
    const previous = this.registrations.get(id)
    const trimmed = accelerator.trim()
    if (trimmed && this.active.get(id) === trimmed && this.registrations.has(id)) {
      return { hotkey: trimmed, registered: true }
    }
    this.unregister(id)
    if (!trimmed) return { hotkey: '', registered: false, message: '快捷键为空' }

    try {
      if (globalShortcut.register(trimmed, callback)) {
        this.registrations.set(id, { accelerator: trimmed, callback })
        this.active.set(id, trimmed)
        return { hotkey: trimmed, registered: true }
      }
    } catch (error) {
      logWarn('hotkey registration threw', { id, hotkey: trimmed, error: String(error) })
    }

    // 注册失败时恢复旧快捷键，避免清掉已有绑定
    if (previous) {
      try {
        if (globalShortcut.register(previous.accelerator, previous.callback)) {
          this.registrations.set(id, previous)
          this.active.set(id, previous.accelerator)
          return { hotkey: trimmed, registered: false, message: `快捷键被占用，已保留 ${previous.accelerator}` }
        }
      } catch {
        /* ignore */
      }
    }
    logWarn('hotkey registration failed', { id, hotkey: trimmed })
    return { hotkey: trimmed, registered: false, message: '快捷键被其他程序占用或格式无效' }
  }

  unregister(id: HotkeyId): void {
    const accelerator = this.active.get(id)
    if (accelerator) {
      try {
        globalShortcut.unregister(accelerator)
      } catch {
        /* ignore */
      }
    }
    this.active.delete(id)
    this.registrations.delete(id)
  }

  dispose(): void {
    for (const id of [...this.active.keys()]) this.unregister(id)
  }
}
