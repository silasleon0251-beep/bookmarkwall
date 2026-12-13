import { globalShortcut } from 'electron'
import type { HotkeyState } from '@shared/types'
import { logWarn } from './logger'

export class HotkeyManager {
  private current: string | null = null
  private callback: (() => void) | null = null

  setCallback(callback: () => void): void {
    this.callback = callback
  }

  private tryRegister(accelerator: string): boolean {
    if (!this.callback) return false
    try {
      return globalShortcut.register(accelerator, () => this.callback?.())
    } catch {
      return false
    }
  }

  register(hotkey: string): HotkeyState {
    const trimmed = hotkey.trim()
    const previous = this.current
    if (previous) {
      try {
        globalShortcut.unregister(previous)
      } catch {
        /* ignore */
      }
      this.current = null
    }
    if (!trimmed) {
      return { hotkey: trimmed, registered: false, message: '快捷键为空' }
    }
    if (!this.callback) {
      return { hotkey: trimmed, registered: false, message: '快捷键回调未初始化' }
    }
    if (this.tryRegister(trimmed)) {
      this.current = trimmed
      return { hotkey: trimmed, registered: true }
    }
    // 恢复旧快捷键，避免一次失败把已有热键清掉
    if (previous && this.tryRegister(previous)) {
      this.current = previous
    }
    logWarn('hotkey registration failed', { hotkey: trimmed })
    return { hotkey: trimmed, registered: false, message: '快捷键被其他程序占用或格式无效' }
  }

  dispose(): void {
    if (this.current) {
      try {
        globalShortcut.unregister(this.current)
      } catch {
        /* ignore */
      }
      this.current = null
    }
  }
}
