import type { AppSettings, SourceBrowser } from './types'

export const APP_DISPLAY_NAME = '书签墙'
export const APP_INTERNAL_NAME = 'BookmarkWall'

export const DEFAULT_TAXONOMY = [
  '编程开发',
  '学习课程',
  '工具软件',
  'AI与创作',
  '游戏娱乐',
  '动漫影视',
  '购物生活',
  '资讯社区',
  '其他'
]

export const DEFAULT_SETTINGS: AppSettings = {
  version: 4,
  theme: 'dark',
  accentColor: 'green',
  density: 'comfortable',
  uiScale: 1,
  iconScale: 1,
  cardSize: 'large',
  sources: {
    overrides: {},
    custom: []
  },
  preview: {
    hoverGenerate: true,
    ttlDays: 30,
    concurrency: 1
  },
  healthCheck: {
    timeoutMs: 12000,
    concurrency: 4,
    checkOnStart: false
  },
  ai: {
    preset: 'deepseek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    temperature: 0.2,
    autoApply: false,
    taxonomy: DEFAULT_TAXONOMY
  },
  system: {
    hotkey: 'Control+Alt+B',
    quickHotkey: 'Control+Alt+K',
    widgetHotkey: 'Control+Alt+Shift+W',
    closeToTray: true,
    startAtLogin: true,
    offline: false
  },
  widget: {
    enabled: false,
    alwaysOnTop: true,
    opacity: 0.94,
    mode: 'pinned',
    display: 'expanded',
    collapsedStyle: 'capsule',
    defaultView: 'pinned',
    iconSize: 'medium',
    theme: 'system'
  },
  firstRun: true
}

export const ACCENT_COLORS = [
  { id: 'green', label: '松绿', swatch: '#428561' },
  { id: 'blue', label: '湖蓝', swatch: '#497ac9' },
  { id: 'purple', label: '浅紫', swatch: '#8a62bd' },
  { id: 'warm', label: '暖橘', swatch: '#bf6e4c' }
] as const

export const AI_PRESETS: Record<string, { baseUrl: string; model: string; label: string }> = {
  deepseek: { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', label: 'DeepSeek' },
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', label: 'OpenAI' },
  ollama: { baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b', label: 'Ollama（本地）' },
  custom: { baseUrl: '', model: '', label: '自定义 OpenAI 兼容接口' }
}

export const SOURCE_ORDER: SourceBrowser[] = [
  'edge',
  'chrome-backup',
  'chrome',
  'quark',
  'doubao',
  'qianwen',
  'local',
  'imported',
  'custom'
]

export const SOURCE_META: Record<SourceBrowser, { label: string; color: string }> = {
  edge: { label: 'Edge', color: '#4f9cf9' },
  chrome: { label: 'Chrome', color: '#f5c451' },
  'chrome-backup': { label: 'Chrome 备份', color: '#f59e0b' },
  quark: { label: '夸克', color: '#8b7cf6' },
  doubao: { label: '豆包', color: '#3dd6c3' },
  qianwen: { label: '千问', color: '#a78bfa' },
  local: { label: '本地书签', color: '#84cc16' },
  imported: { label: '本地导入', color: '#fb923c' },
  custom: { label: '自定义', color: '#94a3b8' }
}

export function sourceColor(browser: string): string {
  return SOURCE_META[browser as SourceBrowser]?.color ?? '#94a3b8'
}

export function sourceLabel(browser: string): string {
  return SOURCE_META[browser as SourceBrowser]?.label ?? browser
}

export const BROWSER_DIRS: Record<string, { label: string; parts: string[]; browser: SourceBrowser }> = {
  edge: { label: 'Edge', parts: ['Microsoft', 'Edge', 'User Data'], browser: 'edge' },
  chrome: { label: 'Chrome', parts: ['Google', 'Chrome', 'User Data'], browser: 'chrome' },
  quark: { label: '夸克', parts: ['Quark', 'User Data'], browser: 'quark' },
  doubao: { label: '豆包', parts: ['Doubao', 'User Data'], browser: 'doubao' },
  qianwen: { label: '千问', parts: ['Qianwen', 'User Data'], browser: 'qianwen' }
}

export const SMART_VIEW_META = [
  { id: 'all', label: '全部收藏', icon: 'LayoutGrid' },
  { id: 'recent-added', label: '最近添加', icon: 'Clock' },
  { id: 'recent-opened', label: '最近打开', icon: 'History' },
  { id: 'frequent', label: '常用', icon: 'Flame' },
  { id: 'untagged', label: '未分类', icon: 'Tag' },
  { id: 'pinned', label: '已置顶', icon: 'Pin' },
  { id: 'ai-suggested', label: 'AI 建议', icon: 'Sparkles' },
  { id: 'duplicates', label: '可能重复', icon: 'Copy' },
  { id: 'broken', label: '失效链接', icon: 'AlertTriangle' },
  { id: 'hidden', label: '已隐藏', icon: 'EyeOff' }
] as const
