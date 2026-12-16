import type { AppSettings, AiPreset, CustomSource, SettingsView } from '@shared/types'
import type { WidgetTheme } from '@shared/types'
import { DEFAULT_SETTINGS, BROWSER_DIRS, ACCENT_COLORS } from '@shared/defaults'
import { readJsonUnknown, writeJsonAtomic } from './atomic'

const PRESETS: AiPreset[] = ['deepseek', 'openai', 'ollama', 'custom']
const THEMES = ['system', 'dark', 'light'] as const
const CARD_SIZES = ['large', 'medium', 'small', 'list'] as const
const WIDGET_THEMES: WidgetTheme[] = ['system', 'dark', 'light', 'warm', 'cool', 'paper']
const WIDGET_ICON_SIZES = ['small', 'medium', 'large'] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asString(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback
}

function asBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function asNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

function asStringArray(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return fallback
  return value.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean)
}

function normalizeCustomSources(value: unknown): CustomSource[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const result: CustomSource[] = []
  for (const raw of value) {
    if (!isRecord(raw)) continue
    const id = asString(raw.id, '').trim()
    const filePath = asString(raw.path, '').trim()
    if (!id || !filePath || seen.has(id)) continue
    seen.add(id)
    result.push({
      id,
      label: asString(raw.label, '自定义书签').trim() || '自定义书签',
      path: filePath,
      enabled: asBool(raw.enabled, true)
    })
  }
  return result
}

function normalizeOverrides(value: unknown): Record<string, boolean> {
  if (!isRecord(value)) return {}
  const result: Record<string, boolean> = {}
  for (const [key, val] of Object.entries(value)) {
    if (typeof val === 'boolean' && key.trim()) result[key] = val
  }
  return result
}

export function normalizeSettings(raw: unknown): AppSettings {
  const source = isRecord(raw) ? raw : {}
  const defaults = DEFAULT_SETTINGS
  const sourceVersion = typeof source.version === 'number' ? source.version : 1
  const theme = THEMES.includes(source.theme as (typeof THEMES)[number])
    ? (source.theme as AppSettings['theme'])
    : defaults.theme
  const density = source.density === 'compact' ? 'compact' : 'comfortable'
  const cardSize = CARD_SIZES.includes(source.cardSize as (typeof CARD_SIZES)[number])
    ? (source.cardSize as AppSettings['cardSize'])
    : defaults.cardSize

  const sources = isRecord(source.sources) ? source.sources : {}
  const preview = isRecord(source.preview) ? source.preview : {}
  const health = isRecord(source.healthCheck) ? source.healthCheck : {}
  const ai = isRecord(source.ai) ? source.ai : {}
  const system = isRecord(source.system) ? source.system : {}
  const widget = isRecord(source.widget) ? source.widget : {}

  const baseUrl = asString(ai.baseUrl, defaults.ai.baseUrl).trim()
  const model = asString(ai.model, defaults.ai.model).trim()
  const taxonomy = asStringArray(ai.taxonomy, defaults.ai.taxonomy)
  const apiKeyEncrypted = asString(ai.apiKeyEncrypted, '').trim()

  const preset = PRESETS.includes(ai.preset as AiPreset) ? (ai.preset as AiPreset) : defaults.ai.preset

  return {
    version: 4,
    theme,
    accentColor: ACCENT_COLORS.find(({ id }) => id === source.accentColor)?.id ?? defaults.accentColor,
    density,
    uiScale: asNumber(source.uiScale, defaults.uiScale, 0.85, 1.25),
    iconScale: asNumber(source.iconScale, defaults.iconScale, 0.85, 1.25),
    cardSize,
    sources: {
      overrides: normalizeOverrides(sources.overrides),
      custom: normalizeCustomSources(sources.custom)
    },
    preview: {
      hoverGenerate: asBool(preview.hoverGenerate, defaults.preview.hoverGenerate),
      ttlDays: Math.round(asNumber(preview.ttlDays, defaults.preview.ttlDays, 1, 365)),
      concurrency: Math.round(asNumber(preview.concurrency, defaults.preview.concurrency, 1, 4))
    },
    healthCheck: {
      timeoutMs: Math.round(asNumber(health.timeoutMs, defaults.healthCheck.timeoutMs, 3000, 60000)),
      concurrency: Math.round(asNumber(health.concurrency, defaults.healthCheck.concurrency, 1, 8)),
      checkOnStart: asBool(health.checkOnStart, defaults.healthCheck.checkOnStart)
    },
    ai: {
      preset,
      baseUrl: baseUrl || defaults.ai.baseUrl,
      model: model || defaults.ai.model,
      temperature: asNumber(ai.temperature, defaults.ai.temperature, 0, 1.5),
      ...(apiKeyEncrypted ? { apiKeyEncrypted } : {}),
      autoApply: asBool(ai.autoApply, defaults.ai.autoApply),
      taxonomy: taxonomy.length > 0 ? taxonomy : defaults.ai.taxonomy
    },
    system: {
      hotkey: asString(system.hotkey, defaults.system.hotkey).trim() || (sourceVersion < 4 ? defaults.system.hotkey : ''),
      quickHotkey: asString(system.quickHotkey, defaults.system.quickHotkey).trim(),
      widgetHotkey: asString(system.widgetHotkey, defaults.system.widgetHotkey).trim(),
      closeToTray: asBool(system.closeToTray, defaults.system.closeToTray),
      startAtLogin: sourceVersion < 3 ? true : asBool(system.startAtLogin, defaults.system.startAtLogin),
      offline: asBool(system.offline, defaults.system.offline)
    },
    widget: {
      enabled: asBool(widget.enabled, defaults.widget.enabled),
      alwaysOnTop: asBool(widget.alwaysOnTop, defaults.widget.alwaysOnTop),
      opacity: asNumber(widget.opacity, defaults.widget.opacity, 0.6, 1),
      mode: widget.mode === 'recent' ? 'recent' : 'pinned',
      display: widget.display === 'collapsed' ? 'collapsed' : 'expanded',
      collapsedStyle: widget.collapsedStyle === 'icon' ? 'icon' : 'capsule',
      defaultView:
        widget.defaultView === 'recent' || widget.defaultView === 'all'
          ? widget.defaultView
          : widget.mode === 'recent'
            ? 'recent'
            : 'pinned',
      iconSize: WIDGET_ICON_SIZES.includes(widget.iconSize as (typeof WIDGET_ICON_SIZES)[number])
        ? (widget.iconSize as AppSettings['widget']['iconSize'])
        : defaults.widget.iconSize,
      theme: WIDGET_THEMES.includes(widget.theme as WidgetTheme)
        ? (widget.theme as WidgetTheme)
        : defaults.widget.theme
    },
    firstRun: asBool(source.firstRun, defaults.firstRun)
  }
}

function deepMerge(base: unknown, patch: unknown): unknown {
  if (!isRecord(base) || !isRecord(patch)) return patch
  const result: Record<string, unknown> = { ...base }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue
    if (isRecord(value) && isRecord(result[key])) {
      result[key] = deepMerge(result[key], value)
    } else {
      result[key] = value
    }
  }
  return result
}

export function sanitizeForRenderer(settings: AppSettings): SettingsView['settings'] {
  const { apiKeyEncrypted, ...ai } = settings.ai
  return {
    ...settings,
    ai: {
      ...ai,
      hasKey: Boolean(apiKeyEncrypted)
    }
  }
}

export class SettingsStore {
  private data: AppSettings

  constructor(private file: string) {
    const raw = readJsonUnknown(file)
    this.data = normalizeSettings(raw)
    if (isRecord(raw) && raw.version !== 4) this.save()
  }

  get(): AppSettings {
    return this.data
  }

  syncWidgetWindowSettings(): void {
    const raw = readJsonUnknown(this.file)
    if (!isRecord(raw) || !isRecord(raw.widget)) return
    const { enabled, alwaysOnTop } = normalizeSettings(raw).widget
    this.data = { ...this.data, widget: { ...this.data.widget, enabled, alwaysOnTop } }
  }

  view(): SettingsView['settings'] {
    return sanitizeForRenderer(this.data)
  }

  set(patch: unknown, options: { allowAiKey?: boolean } = {}): AppSettings {
    const safePatch = isRecord(patch) ? { ...patch } : {}
    if (isRecord(safePatch.ai) && !options.allowAiKey) {
      safePatch.ai = { ...safePatch.ai }
      delete (safePatch.ai as Record<string, unknown>).apiKeyEncrypted
    }
    this.syncWidgetWindowSettings()
    const merged = deepMerge(this.data, safePatch)
    this.data = normalizeSettings(merged)
    this.save()
    return this.data
  }

  save(): void {
    writeJsonAtomic(this.file, this.data)
  }

  isKnownBrowserSource(sourceId: string): boolean {
    const browser = sourceId.split(':')[0]
    return browser in BROWSER_DIRS
  }
}
