import net from 'node:net'
import type { HotkeyId, HotkeyState, WidgetCommand } from '@shared/types'
import { logWarn } from './logger'

export interface HostIpcCallbacks {
  onOpenMain: () => void
  onToggleMain: () => void
  onOpenSettings: () => void
  onRefreshIndex: () => void
  onDelivered: (ids: string[]) => void
  onCommand: (command: WidgetCommand) => void
  onQuit: () => void
  onWidgetSettingsUpdated: () => void
}

type Hotkeys = Record<HotkeyId, HotkeyState>

interface HostMessage {
  requestId?: number
  hotkeys?: Hotkeys
  type?: string
  command?: WidgetCommand
  ids?: string[]
}

const PIPE = '\\\\.\\pipe\\BookmarkWall.Host.v1' + (process.env.BOOKMARKWALL_TEST_INSTANCE ?? '')

export class HostIpcClient {
  private sequence = 0
  private pending = new Map<number, (result?: Hotkeys) => void>()
  private socket: net.Socket | null = null
  private buffer = ''
  private closed = false
  private reconnectTimer: NodeJS.Timeout | null = null

  constructor(private callbacks: HostIpcCallbacks) {}

  connect(): void {
    if (this.closed || this.socket) return
    const socket = net.createConnection(PIPE)
    this.socket = socket
    socket.setEncoding('utf8')
    socket.on('connect', () => {
      this.send({ type: 'main-opened' })
    })
    socket.on('data', (chunk: string) => {
      this.buffer += chunk
      let index = this.buffer.indexOf('\n')
      while (index >= 0) {
        const line = this.buffer.slice(0, index).trim()
        this.buffer = this.buffer.slice(index + 1)
        if (line) this.handle(line)
        index = this.buffer.indexOf('\n')
      }
    })
    socket.on('error', () => {
      /* host may not be running yet */
    })
    socket.on('close', () => {
      this.buffer = ''
      for (const finish of this.pending.values()) finish()
      this.socket = null
      if (this.closed || this.reconnectTimer) return
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null
        this.connect()
      }, 2000)
    })
  }

  send(message: Record<string, unknown>): boolean {
    if (!this.socket || this.socket.destroyed) return false
    try {
      this.socket.write(`${JSON.stringify(message)}\n`)
      return true
    } catch (error) {
      logWarn('host ipc send failed', { error: String(error) })
      return false
    }
  }

  reloadSettings(): Promise<Hotkeys | undefined> {
    const requestId = ++this.sequence
    return new Promise(resolve => {
      const timer = setTimeout(() => finish(), 2500)
      const finish = (result?: Hotkeys): void => {
        clearTimeout(timer)
        this.pending.delete(requestId)
        resolve(result)
      }
      this.pending.set(requestId, finish)
      if (!this.send({ type: 'settings-changed', requestId })) finish()
    })
  }

  close(): void {
    this.closed = true
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.socket && !this.socket.destroyed) {
      try {
        this.send({ type: 'main-closed' })
        this.socket.end()
      } catch {
        /* ignore */
      }
    }
    this.socket = null
  }

  private handle(line: string): void {
    let message: HostMessage
    try {
      message = JSON.parse(line) as HostMessage
    } catch {
      return
    }
    switch (message.type) {
      case 'widget-settings-updated':
        this.callbacks.onWidgetSettingsUpdated()
        break
      case 'hotkey-status':
        if (message.requestId) this.pending.get(message.requestId)?.(message.hotkeys)
        break
      case 'commands-removed':
        if (Array.isArray(message.ids)) this.callbacks.onDelivered(message.ids)
        break
      case 'open-main':
        this.callbacks.onOpenMain()
        break
      case 'toggle-main':
        this.callbacks.onToggleMain()
        break
      case 'open-settings':
        this.callbacks.onOpenSettings()
        break
      case 'refresh-index':
        this.callbacks.onRefreshIndex()
        break
      case 'command':
        if (message.command) this.callbacks.onCommand(message.command)
        break
      case 'quit-main':
        this.callbacks.onQuit()
        break
      default:
        break
    }
  }

  ack(ids: string[]): void {
    this.send({ type: 'ack-commands', ids })
  }
}
