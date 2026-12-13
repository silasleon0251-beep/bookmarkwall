import { Menu, Tray, app, nativeImage } from 'electron'
import path from 'node:path'
import { logInfo, logWarn } from './logger'

export function createTray(options: {
  onToggle: () => void
  onShow: () => void
  onQuick: () => void
  onToggleWidget: () => void
  isWidgetVisible: () => boolean
  onRefresh: () => void
  onCheck: () => void
  onSettings: () => void
  onQuit: () => void
}): Tray | null {
  const iconPath = path.join(__dirname, '../../build/tray.png')
  let image = nativeImage.createFromPath(iconPath)
  if (image.isEmpty()) {
    image = nativeImage.createFromPath(path.join(__dirname, '../../build/icon.png'))
  }
  if (image.isEmpty()) {
    logWarn('tray icon missing', { iconPath })
    return null
  }
  const tray = new Tray(image.resize({ width: 16, height: 16 }))
  tray.setToolTip('书签墙')
  logInfo('tray created')
  const menu = Menu.buildFromTemplate([
    { label: '显示 / 隐藏书签墙', click: options.onToggle },
    { label: '快速搜索…', click: options.onQuick },
    { label: '桌面小组件', click: options.onToggleWidget },
    { type: 'separator' },
    { label: '刷新书签', click: options.onRefresh },
    { label: '检查失效链接', click: options.onCheck },
    { type: 'separator' },
    { label: '设置…', click: options.onSettings },
    { type: 'separator' },
    {
      label: '退出',
      click: options.onQuit
    }
  ])
  void options.isWidgetVisible
  tray.setContextMenu(menu)
  tray.on('click', () => options.onToggle())
  tray.on('double-click', () => options.onShow())
  return tray
}

export function showTrayHint(tray: Tray | null): void {
  if (!tray) return
  try {
    tray.displayBalloon({
      title: '书签墙',
      content: '已最小化到托盘。右键托盘图标可以退出应用。'
    })
  } catch {
    /* balloon may be unavailable */
  }
}

export function setAppUserModelId(): void {
  app.setAppUserModelId('com.bookmarkwall.app')
}
