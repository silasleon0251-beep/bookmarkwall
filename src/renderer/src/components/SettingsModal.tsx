import { useEffect, useState, type JSX, type ReactNode } from 'react'
import type { AppInfo, BackupInfo, HotkeyId, HotkeyState, SettingsView, Snapshot } from '@shared/types'
import {
  Archive,
  Check,
  Download,
  FolderOpen,
  Loader2,
  RefreshCw,
  Sparkles,
  Upload,
  X
} from 'lucide-react'
import { errorText, unwrap } from '../lib/api'
import { absoluteDateTime, formatNumber } from '../lib/format'
import { ACCENT_COLORS, AI_PRESETS } from '@shared/defaults'

type Tab = 'sources' | 'appearance' | 'preview' | 'health' | 'efficiency' | 'ai' | 'system' | 'data' | 'about'

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'sources', label: '数据源' },
  { id: 'appearance', label: '外观' },
  { id: 'preview', label: '预览' },
  { id: 'health', label: '失效检查' },
  { id: 'efficiency', label: '快捷与小组件' },
  { id: 'ai', label: 'AI' },
  { id: 'system', label: '系统' },
  { id: 'data', label: '备份与数据' },
  { id: 'about', label: '关于' }
]

interface SettingsModalProps {
  open: boolean
  settings: SettingsView['settings'] | null
  snapshot: Snapshot | null
  sidebarOpen: boolean
  onSidebarChange: (open: boolean) => void
  onClose: () => void
  onSettings: (settings: SettingsView['settings']) => void
  onReload: () => Promise<void>
  onNotify: (kind: 'success' | 'error' | 'info' | 'warn', message: string) => void
}

function Row({
  title,
  description,
  children
}: {
  title: string
  description?: string
  children: ReactNode
}): JSX.Element {
  return (
    <div className="setting-row">
      <div className="setting-label">
        <strong>{title}</strong>
        {description && <span>{description}</span>}
      </div>
      <div className="setting-control">{children}</div>
    </div>
  )
}

function Toggle({
  checked,
  onChange,
  disabled
}: {
  checked: boolean
  onChange: (value: boolean) => void
  disabled?: boolean
}): JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={`toggle ${checked ? 'on' : ''}`}
      onClick={() => onChange(!checked)}
      disabled={disabled}
    >
      <span />
    </button>
  )
}

export default function SettingsModal({
  open,
  settings,
  snapshot,
  sidebarOpen,
  onSidebarChange,
  onClose,
  onSettings,
  onReload,
  onNotify
}: SettingsModalProps): JSX.Element | null {
  const [tab, setTab] = useState<Tab>('sources')
  const [busy, setBusy] = useState('')
  const [backups, setBackups] = useState<BackupInfo[]>([])
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null)
  const [hotkeyDraft, setHotkeyDraft] = useState<Record<HotkeyId, string>>({
    main: 'Control+Alt+B',
    quick: 'Control+Alt+K',
    widget: 'Control+Alt+Shift+W'
  })
  const [hotkeyStates, setHotkeyStates] = useState<Record<HotkeyId, HotkeyState> | null>(null)
  const [aiDraft, setAiDraft] = useState({
    preset: 'deepseek',
    baseUrl: '',
    model: '',
    temperature: 0.2,
    autoApply: false,
    apiKey: '',
    taxonomy: ''
  })
  const [testReply, setTestReply] = useState('')

  useEffect(() => {
    if (!open || !settings) return
    setHotkeyDraft({
      main: settings.system.hotkey,
      quick: settings.system.quickHotkey,
      widget: settings.system.widgetHotkey
    })
    setAiDraft({
      preset: settings.ai.preset,
      baseUrl: settings.ai.baseUrl,
      model: settings.ai.model,
      temperature: settings.ai.temperature,
      autoApply: settings.ai.autoApply,
      apiKey: '',
      taxonomy: settings.ai.taxonomy.join(', ')
    })
    void unwrap(window.api.app.info()).then(setAppInfo).catch(() => setAppInfo(null))
    void unwrap(window.api.transfer.listBackups()).then(setBackups).catch(() => setBackups([]))
  }, [open, settings])

  if (!open || !settings) return null

  const applyPatch = async (patch: Record<string, unknown>, message = '设置已保存'): Promise<void> => {
    setBusy('settings')
    try {
      const result = await unwrap(window.api.settings.set(patch))
      onSettings(result.settings)
      setHotkeyStates(result.hotkeys)
      const failed = Object.values(result.hotkeys).filter((state) => state.hotkey && !state.registered && state.message)
      if (failed.length > 0) {
        onNotify('warn', failed.map((state) => state.message).join('；'))
      } else if (message) {
        onNotify('success', message)
      }
    } catch (error) {
      onNotify('error', errorText(error))
    } finally {
      setBusy('')
    }
  }

  const refreshBackups = async (): Promise<void> => {
    try {
      setBackups(await unwrap(window.api.transfer.listBackups()))
    } catch {
      /* ignore */
    }
  }

  const renderSources = (): JSX.Element => (
    <div className="settings-pane">
      <div className="pane-heading">
        <div>
          <h3>浏览器书签来源</h3>
          <p>应用只读取这些文件，不会修改。关闭某个来源只会影响应用内展示。</p>
        </div>
        <div className="pane-actions">
          <button type="button" className="ghost-button small" onClick={() => void onReload()} disabled={busy === 'reload'}>
            {busy === 'reload' ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
            重新扫描
          </button>
          <button
            type="button"
            className="ghost-button small"
            onClick={async () => {
              try {
                await unwrap(window.api.sources.pickFile())
                await onReload()
              } catch (error) {
                onNotify('error', errorText(error))
              }
            }}
          >
            <FolderOpen size={14} />
            添加文件
          </button>
        </div>
      </div>

      <ul className="source-detail-list">
        {(snapshot?.sources ?? []).map((source) => (
          <li key={source.id} className={source.enabled ? '' : 'disabled'}>
            <div className="source-detail-main">
              <div className="source-detail-title">
                <strong>{source.label}</strong>
                {source.error && <span className="mini-badge danger">读取失败</span>}
                <span className="source-detail-count">{formatNumber(source.count)} 条</span>
              </div>
              <code className="source-path" title={source.filePath}>
                {source.filePath}
              </code>
              <div className="source-detail-meta">
                {source.mtime ? `文件更新于 ${absoluteDateTime(source.mtime)}` : '文件不存在'}
                {source.error ? ` · ${source.error}` : ''}
              </div>
            </div>
            <Toggle
              checked={source.enabled}
              onChange={async (value) => {
                setBusy(`source-${source.id}`)
                try {
                  await unwrap(window.api.sources.setEnabled(source.id, value))
                  await onReload()
                } catch (error) {
                  onNotify('error', errorText(error))
                } finally {
                  setBusy('')
                }
              }}
              disabled={busy === `source-${source.id}`}
            />
          </li>
        ))}
        {(snapshot?.sources ?? []).length === 0 && <li className="empty-line">没有发现可用的书签文件</li>}
      </ul>

      <div className="hint-card">
        <strong>关于 Chrome</strong>
        <p>
          当前 Chrome 的 Bookmarks 可能为空，应用会自动把 <code>Bookmarks.bak</code> 作为“Chrome 备份”来源。
          应用不会写回浏览器书签，标签和备注只存在应用自己的数据目录里。
        </p>
      </div>
    </div>
  )

  const renderAppearance = (): JSX.Element => (
    <div className="settings-pane">
      <Row title="主题" description="跟随系统或手动选择深色/浅色">
        <div className="segmented">
          {(['system', 'dark', 'light'] as const).map((theme) => (
            <button
              key={theme}
              type="button"
              className={settings.theme === theme ? 'on' : ''}
              onClick={() => void applyPatch({ theme })}
            >
              {theme === 'system' ? '跟随系统' : theme === 'dark' ? '深色' : '浅色'}
            </button>
          ))}
        </div>
      </Row>
      <Row title="主题颜色">
        <div className="theme-colors" role="group" aria-label="主题颜色">
          {ACCENT_COLORS.map(({ id, label, swatch }) => (
            <button key={id} type="button" className="ghost-button small"
              aria-pressed={settings.accentColor === id} onClick={() => void applyPatch({ accentColor: id })}>
              <span style={{ backgroundColor: swatch }} aria-hidden="true" />{label}
            </button>
          ))}
        </div>
      </Row>
      <Row title="侧栏">
        <select aria-label="侧栏" value={sidebarOpen ? 'open' : 'closed'}
          onChange={(event) => onSidebarChange(event.target.value === 'open')}>
          <option value="open">展开</option><option value="closed">收起</option>
        </select>
      </Row>
      <Row title="书签样式" description="大卡片显示网页预览">
        <div className="segmented">
          {(['large', 'medium', 'small', 'list'] as const).map((size) => (
            <button
              key={size}
              type="button"
              className={settings.cardSize === size ? 'on' : ''}
              onClick={() => void applyPatch({ cardSize: size })}
            >
              {size === 'large' ? '大卡片' : size === 'medium' ? '中卡片' : size === 'small' ? '小卡片' : '列表'}
            </button>
          ))}
        </div>
      </Row>
      <Row title="界面缩放" description="主界面文字、间距和整体布局（85%–125%）">
        <input
          type="range"
          min={0.85}
          max={1.25}
          step={0.05}
          value={settings.uiScale}
          onChange={(event) => void applyPatch({ uiScale: Number(event.target.value) }, '')}
        />
        <span className="range-value">{Math.round(settings.uiScale * 100)}%</span>
      </Row>
      <Row title="图标缩放" description="顶部栏、筛选抽屉和标签图标（不影响卡片大小）">
        <input
          type="range"
          min={0.85}
          max={1.25}
          step={0.05}
          value={settings.iconScale}
          onChange={(event) => void applyPatch({ iconScale: Number(event.target.value) }, '')}
        />
        <span className="range-value">{Math.round(settings.iconScale * 100)}%</span>
      </Row>
      <Row title="卡片内边距" description="保留旧版舒适/紧凑的细节密度">
        <div className="segmented">
          {(['comfortable', 'compact'] as const).map((density) => (
            <button
              key={density}
              type="button"
              className={settings.density === density ? 'on' : ''}
              onClick={() => void applyPatch({ density })}
            >
              {density === 'comfortable' ? '舒适' : '紧凑'}
            </button>
          ))}
        </div>
      </Row>
    </div>
  )

  const renderPreview = (): JSX.Element => (
    <div className="settings-pane">
      <Row title="悬停自动生成预览" description="鼠标在卡片上停留 1.2 秒后，在后台截取网页封面">
        <Toggle
          checked={settings.preview.hoverGenerate}
          onChange={(value) => void applyPatch({ preview: { hoverGenerate: value } })}
        />
      </Row>
      <Row title="预览缓存天数" description="超过天数的截图会在下次需要时重新生成">
        <input
          type="number"
          min={1}
          max={365}
          className="number-input"
          value={settings.preview.ttlDays}
          onChange={(event) => void applyPatch({ preview: { ttlDays: Number(event.target.value) } }, '')}
        />
      </Row>
      <Row title="清除图片缓存" description="删除 favicon 和网页截图缓存，不会删除书签或标签">
        <button
          type="button"
          className="ghost-button small"
          onClick={async () => {
            try {
              await unwrap(window.api.media.clearCache())
              await onReload()
              onNotify('success', '图片缓存已清除')
            } catch (error) {
              onNotify('error', errorText(error))
            }
          }}
        >
          清除缓存
        </button>
      </Row>
      <div className="hint-card">
        <strong>隐私提示</strong>
        <p>生成预览会在后台访问目标网页，可能显示登录页。离线模式下不会联网。</p>
      </div>
    </div>
  )

  const renderHealth = (): JSX.Element => (
    <div className="settings-pane">
      <Row title="启动后自动检查" description="应用启动 5 秒后检查所有 http/https 收藏，会联网">
        <Toggle
          checked={settings.healthCheck.checkOnStart}
          onChange={(value) => void applyPatch({ healthCheck: { checkOnStart: value } })}
        />
      </Row>
      <Row title="超时时间" description="单个链接的最长等待时间（毫秒）">
        <input
          type="number"
          min={3000}
          max={60000}
          step={1000}
          className="number-input"
          value={settings.healthCheck.timeoutMs}
          onChange={(event) => void applyPatch({ healthCheck: { timeoutMs: Number(event.target.value) } }, '')}
        />
      </Row>
      <Row title="并发数" description="同时检查的链接数量，过高可能被站点限流">
        <input
          type="number"
          min={1}
          max={8}
          className="number-input"
          value={settings.healthCheck.concurrency}
          onChange={(event) => void applyPatch({ healthCheck: { concurrency: Number(event.target.value) } }, '')}
        />
      </Row>
      <div className="hint-card">
        <strong>判定规则</strong>
        <p>404/410 视为失效；401/403/429 视为被拦截；超时、DNS 失败视为无法访问。不会自动删除任何书签。</p>
      </div>
    </div>
  )

  const renderAi = (): JSX.Element => (
    <div className="settings-pane">
      <Row title="服务预设" description="兼容 OpenAI Chat Completions 接口，可接 DeepSeek / OpenAI / Ollama">
        <select
          value={aiDraft.preset}
          onChange={(event) => {
            const preset = event.target.value as keyof typeof AI_PRESETS
            setAiDraft((draft) => ({
              ...draft,
              preset,
              baseUrl: AI_PRESETS[preset].baseUrl || draft.baseUrl,
              model: AI_PRESETS[preset].model || draft.model
            }))
          }}
        >
          {Object.entries(AI_PRESETS).map(([key, preset]) => (
            <option key={key} value={key}>
              {preset.label}
            </option>
          ))}
        </select>
      </Row>
      <Row title="接口地址" description="例如 https://api.deepseek.com/v1">
        <input
          type="text"
          value={aiDraft.baseUrl}
          onChange={(event) => setAiDraft((draft) => ({ ...draft, baseUrl: event.target.value }))}
        />
      </Row>
      <Row title="模型" description="例如 deepseek-chat">
        <input
          type="text"
          value={aiDraft.model}
          onChange={(event) => setAiDraft((draft) => ({ ...draft, model: event.target.value }))}
        />
      </Row>
      <Row title="API Key" description="使用 Windows DPAPI 加密后保存在本机，不会写入日志">
        <input
          type="password"
          value={aiDraft.apiKey}
          placeholder={settings.ai.hasKey ? '已保存，留空则不修改' : '粘贴 API Key'}
          onChange={(event) => setAiDraft((draft) => ({ ...draft, apiKey: event.target.value }))}
        />
      </Row>
      <Row title="自动应用" description="关闭时，AI 结果需要你在审阅面板确认后才会写入标签">
        <Toggle
          checked={aiDraft.autoApply}
          onChange={(value) => setAiDraft((draft) => ({ ...draft, autoApply: value }))}
        />
      </Row>
      <Row title="分类列表" description="用逗号分隔，AI 只能从这些分类中选择">
        <textarea
          className="small-textarea"
          value={aiDraft.taxonomy}
          onChange={(event) => setAiDraft((draft) => ({ ...draft, taxonomy: event.target.value }))}
        />
      </Row>
      <div className="pane-actions">
        <button
          type="button"
          className="primary-button small"
          disabled={busy === 'ai-save'}
          onClick={async () => {
            setBusy('ai-save')
            setTestReply('')
            try {
              await unwrap(
                window.api.ai.setConfig({
                  preset: aiDraft.preset,
                  baseUrl: aiDraft.baseUrl,
                  model: aiDraft.model,
                  autoApply: aiDraft.autoApply,
                  taxonomy: aiDraft.taxonomy.split(/[,，\n]/).map((item) => item.trim()).filter(Boolean),
                  apiKey: aiDraft.apiKey || undefined
                })
              )
              setAiDraft((draft) => ({ ...draft, apiKey: '' }))
              await onReload()
              onNotify('success', 'AI 设置已保存')
            } catch (error) {
              onNotify('error', errorText(error))
            } finally {
              setBusy('')
            }
          }}
        >
          {busy === 'ai-save' ? <Loader2 size={14} className="spin" /> : <Check size={14} />}
          保存 AI 设置
        </button>
        <button
          type="button"
          className="ghost-button small"
          disabled={busy === 'ai-test'}
          onClick={async () => {
            setBusy('ai-test')
            setTestReply('')
            try {
              const result = await unwrap(window.api.ai.test())
              setTestReply(result.reply)
              onNotify('success', 'AI 连接正常')
            } catch (error) {
              setTestReply(errorText(error))
              onNotify('error', errorText(error))
            } finally {
              setBusy('')
            }
          }}
        >
          {busy === 'ai-test' ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
          测试连接
        </button>
        {settings.ai.hasKey && (
          <button
            type="button"
            className="danger-link"
            onClick={async () => {
              if (!window.confirm('确定清除已保存的 API Key？')) return
              try {
                await unwrap(window.api.ai.setConfig({ clearKey: true }))
                await onReload()
                onNotify('success', 'API Key 已清除')
              } catch (error) {
                onNotify('error', errorText(error))
              }
            }}
          >
            清除 Key
          </button>
        )}
      </div>
      {testReply && <pre className="test-reply">{testReply}</pre>}
      <div className="hint-card">
        <strong>隐私</strong>
        <p>
          调用 AI 时只会发送标题、域名、文件夹路径和已有标签，不发送网页内容、Cookie 或完整 URL 参数。结果会缓存在本机。
        </p>
      </div>
    </div>
  )

  const renderEfficiency = (): JSX.Element => (
    <div className="settings-pane">
      <Row title="主窗口快捷键" description="呼出 / 隐藏完整书签墙">
        <input
          type="text"
          value={hotkeyDraft.main}
          onChange={(event) => setHotkeyDraft((current) => ({ ...current, main: event.target.value }))}
        />
      </Row>
      <Row title="快捷面板快捷键" description="呼出悬浮搜索面板（推荐 Ctrl+Alt+K）">
        <input
          type="text"
          value={hotkeyDraft.quick}
          onChange={(event) => setHotkeyDraft((current) => ({ ...current, quick: event.target.value }))}
        />
      </Row>
      <Row title="桌面小组件快捷键" description="显示 / 隐藏悬浮小组件">
        <input
          type="text"
          value={hotkeyDraft.widget}
          onChange={(event) => setHotkeyDraft((current) => ({ ...current, widget: event.target.value }))}
        />
      </Row>
      <div className="pane-actions">
        <button
          type="button"
          className="primary-button small"
          onClick={() =>
            void applyPatch(
              {
                system: {
                  hotkey: hotkeyDraft.main,
                  quickHotkey: hotkeyDraft.quick,
                  widgetHotkey: hotkeyDraft.widget
                }
              },
              '快捷键已应用'
            )
          }
        >
          应用快捷键
        </button>
        <button
          type="button"
          className="ghost-button small"
          onClick={() =>
            setHotkeyDraft({
              main: 'Control+Alt+B',
              quick: 'Control+Alt+K',
              widget: 'Control+Alt+Shift+W'
            })
          }
        >
          恢复默认
        </button>
      </div>
      {hotkeyStates && (
        <div className="hotkey-state-list">
          {(['main', 'quick', 'widget'] as HotkeyId[]).map((id) => (
            <div key={id} className={`inline-status ${!hotkeyStates[id].hotkey || hotkeyStates[id].registered ? 'ok' : 'bad'}`}>
              {id === 'main' ? '主窗口' : id === 'quick' ? '快捷面板' : '小组件'}：
              {!hotkeyStates[id].hotkey ? '已停用' : hotkeyStates[id].registered ? `已生效（${hotkeyStates[id].hotkey}）` : hotkeyStates[id].message}
            </div>
          ))}
        </div>
      )}

      <div className="hint-card">
        <strong>快捷面板</strong>
        <p>按快捷键呼出悬浮搜索，方向键选择、Enter 用默认浏览器打开、Esc 关闭。失焦也会自动隐藏。</p>
      </div>

      <Row title="启用桌面小组件" description="在桌面显示置顶收藏的悬浮面板">
        <Toggle
          checked={settings.widget.enabled}
          onChange={(value) => void applyPatch({ widget: { enabled: value } })}
        />
      </Row>
      <Row title="小组件置顶" description="让小组件始终浮在其他窗口上方">
        <Toggle
          checked={settings.widget.alwaysOnTop}
          onChange={(value) => void applyPatch({ widget: { alwaysOnTop: value } })}
        />
      </Row>
      <Row title="小组件透明度" description="0.6–1.0，越小越透明">
        <input
          type="range"
          min={0.6}
          max={1}
          step={0.02}
          value={settings.widget.opacity}
          onChange={(event) => void applyPatch({ widget: { opacity: Number(event.target.value) } }, '')}
        />
        <span className="range-value">{Math.round(settings.widget.opacity * 100)}%</span>
      </Row>
      <Row title="悬停展开" description="移入挂件自动展开，移出或打开网站后自动收起">
        <span className="range-value">自动</span>
      </Row>
      <Row title="收起样式" description="收起后的挂件形态，拖动时可吸附到屏幕或其他窗口边缘">
        <select
          value={settings.widget.collapsedStyle}
          onChange={(event) =>
            void applyPatch({ widget: { collapsedStyle: event.target.value as 'capsule' | 'icon' } })
          }
        >
          <option value="capsule">胶囊 / 窄条</option>
          <option value="icon">桌面图标</option>
        </select>
      </Row>
      <Row title="默认视图" description="展开后首先显示的内容">
        <select
          value={settings.widget.defaultView}
          onChange={(event) =>
            void applyPatch({ widget: { defaultView: event.target.value as 'pinned' | 'recent' | 'all' } })
          }
        >
          <option value="pinned">置顶收藏</option>
          <option value="recent">最近使用</option>
          <option value="all">全部收藏</option>
        </select>
      </Row>
      <Row title="小组件主题" description="图标网格的背景、文字和圆点配色">
        <select
          value={settings.widget.theme}
          onChange={(event) =>
            void applyPatch({ widget: { theme: event.target.value as typeof settings.widget.theme } })
          }
        >
          <option value="system">跟随系统</option>
          <option value="dark">深色</option>
          <option value="light">浅色</option>
          <option value="warm">暖色</option>
          <option value="cool">冷色</option>
          <option value="paper">纸感</option>
        </select>
      </Row>
      <Row title="小组件图标大小" description="4 列 × 2 行图标网格的图标尺寸">
        <div className="segmented">
          {(['small', 'medium', 'large'] as const).map((size) => (
            <button
              key={size}
              type="button"
              className={settings.widget.iconSize === size ? 'on' : ''}
              onClick={() => void applyPatch({ widget: { iconSize: size } })}
            >
              {size === 'small' ? '小' : size === 'medium' ? '中' : '大'}
            </button>
          ))}
        </div>
      </Row>
    </div>
  )

  const renderSystem = (): JSX.Element => (
    <div className="settings-pane">
      <Row title="关闭时最小化到托盘（独立模式）" description="原生宿主模式下不生效；关闭主窗口会退出 Electron，只保留宿主">
        <Toggle
          checked={settings.system.closeToTray}
          onChange={(value) => void applyPatch({ system: { closeToTray: value } })}
        />
      </Row>
      <Row title="开机自动启动" description="登录 Windows 后启动原生宿主（仅需约 15 MB）">
        <Toggle
          checked={settings.system.startAtLogin}
          onChange={(value) => void applyPatch({ system: { startAtLogin: value } })}
        />
      </Row>
      <Row title="离线模式" description="禁用 favicon 网络请求、网页截图、失效检查与 AI">
        <Toggle
          checked={settings.system.offline}
          onChange={(value) => void applyPatch({ system: { offline: value } })}
        />
      </Row>
    </div>
  )

  const restoreBackup = async (id: string | null): Promise<void> => {
    try {
      if (!await unwrap(window.api.transfer.restore(id))) return
      await onReload()
      await refreshBackups()
      onNotify('success', '备份已恢复')
    } catch (error) {
      onNotify('error', errorText(error))
    }
  }

  const renderData = (): JSX.Element => (
    <div className="settings-pane">
      <div className="pane-actions">
        <button
          type="button"
          className="ghost-button small"
          onClick={async () => {
            try {
              const result = await unwrap(window.api.transfer.exportJson())
              if (result.path) onNotify('success', `已导出 ${result.count} 条到 ${result.path}`)
            } catch (error) {
              onNotify('error', errorText(error))
            }
          }}
        >
          <Download size={14} />
          导出 JSON 备份
        </button>
        <button
          type="button"
          className="ghost-button small"
          onClick={async () => {
            try {
              const result = await unwrap(window.api.transfer.exportHtml())
              if (result.path) onNotify('success', `已导出 ${result.count} 条书签 HTML`)
            } catch (error) {
              onNotify('error', errorText(error))
            }
          }}
        >
          <Download size={14} />
          导出书签 HTML
        </button>
        <button
          type="button"
          className="ghost-button small"
          onClick={async () => {
            try {
              const result = await unwrap(window.api.transfer.importHtml())
              if (result.total > 0) {
                await onReload()
                onNotify('success', `导入 ${result.imported} 条，跳过重复 ${result.skipped} 条`)
              }
            } catch (error) {
              onNotify('error', errorText(error))
            }
          }}
        >
          <Upload size={14} />
          导入书签 HTML
        </button>
        <button
          type="button"
          className="ghost-button small"
          onClick={async () => {
            try {
              await unwrap(window.api.transfer.backupNow())
              await refreshBackups()
              onNotify('success', '已创建备份')
            } catch (error) {
              onNotify('error', errorText(error))
            }
          }}
        >
          <Archive size={14} />
          立即备份
        </button>
      </div>

      <p>JSON 保存本地书签、导入记录和整理信息。迁移浏览器中的网址请另行导出书签 HTML。</p>
      <button type="button" className="ghost-button small" onClick={() => void restoreBackup(null)}>
        <Upload size={14} />从 JSON 备份恢复
      </button>
      <h4>备份历史</h4>
      <ul className="backup-list">
        {backups.map((backup) => (
          <li key={backup.id}>
            <div>
              <strong>{absoluteDateTime(backup.createdAt)}</strong>
              <span>{formatNumber(Math.round(backup.size / 1024))} KB</span>
            </div>
            <button
              type="button"
              className="ghost-button tiny"
              onClick={() => void restoreBackup(backup.id)}
            >
              恢复
            </button>
          </li>
        ))}
        {backups.length === 0 && <li className="empty-line">暂无备份</li>}
      </ul>

      <div className="pane-actions">
        <button
          type="button"
          className="ghost-button small"
          onClick={() => void unwrap(window.api.app.openDataFolder()).catch(() => undefined)}
        >
          <FolderOpen size={14} />
          打开数据目录
        </button>
        <button
          type="button"
          className="ghost-button small"
          onClick={() => void unwrap(window.api.app.openLogFolder()).catch(() => undefined)}
        >
          <FolderOpen size={14} />
          打开日志目录
        </button>
      </div>
      <div className="hint-card">
        <strong>数据位置</strong>
        <p>{appInfo?.dataDir ?? '…'}</p>
      </div>
    </div>
  )

  const renderAbout = (): JSX.Element => (
    <div className="settings-pane">
      <div className="about-block">
        <div className="about-logo">墙</div>
        <div>
          <h3>书签墙</h3>
          <p>把本机多个浏览器的收藏合并成一堵可搜索、可整理、可截图的卡片墙。</p>
        </div>
      </div>
      <ul className="about-list">
        <li>
          <span>版本</span>
          <code>{appInfo?.version ?? '…'}</code>
        </li>
        <li>
          <span>Electron</span>
          <code>{appInfo?.electron ?? '…'}</code>
        </li>
        <li>
          <span>Chromium</span>
          <code>{appInfo?.chrome ?? '…'}</code>
        </li>
        <li>
          <span>数据目录</span>
          <code>{appInfo?.dataDir ?? '…'}</code>
        </li>
        <li>
          <span>日志目录</span>
          <code>{appInfo?.logDir ?? '…'}</code>
        </li>
      </ul>
      <div className="hint-card">
        <strong>只读承诺</strong>
        <p>应用不会修改任何浏览器书签文件。所有标签、备注、置顶和打开记录都保存在应用自己的数据目录。</p>
      </div>
      <div className="shortcut-list">
        <h4>快捷键</h4>
        <p><kbd>/</kbd> 聚焦搜索</p>
        <p><kbd>方向键</kbd> 在卡片间移动</p>
        <p><kbd>Enter</kbd> 打开当前卡片</p>
        <p><kbd>Esc</kbd> 关闭面板 / 清空搜索</p>
      </div>
    </div>
  )

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={(event) => event.stopPropagation()}>
        <header className="settings-header">
          <div>
            <h2 id="settings-title">设置</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} title="关闭">
            <X size={18} />
          </button>
        </header>
        <div className="settings-body">
          <nav className="settings-tabs" aria-label="设置分类">
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={tab === item.id ? 'on' : ''}
                aria-current={tab === item.id ? 'page' : undefined}
                onClick={() => setTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>
          <div className="settings-content">
            <h3 className="settings-section-title">{TABS.find((item) => item.id === tab)?.label}</h3>
            {tab === 'sources' && renderSources()}
            {tab === 'appearance' && renderAppearance()}
            {tab === 'preview' && renderPreview()}
            {tab === 'health' && renderHealth()}
            {tab === 'efficiency' && renderEfficiency()}
            {tab === 'ai' && renderAi()}
            {tab === 'system' && renderSystem()}
            {tab === 'data' && renderData()}
            {tab === 'about' && renderAbout()}
          </div>
        </div>
      </div>
    </div>
  )
}
