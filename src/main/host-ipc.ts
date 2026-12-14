import net from 'node:net'
import type { WidgetCommand } from '@shared/types'
import { logWarn } from './logger'

export interface HostIpcCallbacks {
  onOpenMain: () => void
  onToggleMain: () => void
  onOpenSettings: () => void
  onRefreshIndex: () => void
  onCommand: (command: WidgetCommand) => void
  onQuit: () => void
}

interface HostMessage {
  type?: string
  command?: WidgetCommand
  ids?: string[]
}

const PIPE = '\\\\.\\pipe\\BookmarkWall.Host.v1'

export class HostIpcClient {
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
