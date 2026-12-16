import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/defaults'
import { normalizeSettings, sanitizeForRenderer } from '@main/store/settings'

describe('settings normalization', () => {
  it('falls back to defaults for missing or invalid values', () => {
    const settings = normalizeSettings({ theme: 'neon', preview: { ttlDays: -5 }, system: { hotkey: '' } })
    expect(settings.theme).toBe(DEFAULT_SETTINGS.theme)
    expect(settings.accentColor).toBe(DEFAULT_SETTINGS.accentColor)
    expect(settings.preview.ttlDays).toBe(1)
    expect(settings.system.hotkey).toBe(DEFAULT_SETTINGS.system.hotkey)
    expect(settings.system.quickHotkey).toBe('Control+Alt+K')
    expect(settings.system.widgetHotkey).toBe('Control+Alt+Shift+W')
    expect(settings.widget.enabled).toBe(false)
    expect(settings.widget.alwaysOnTop).toBe(true)
    expect(settings.widget.display).toBe('expanded')
    expect(settings.widget.collapsedStyle).toBe('capsule')
    expect(settings.widget.defaultView).toBe('pinned')
    expect(settings.uiScale).toBe(1)
    expect(settings.iconScale).toBe(1)
    expect(settings.cardSize).toBe('large')
    expect(settings.widget.theme).toBe('system')
    expect(settings.widget.iconSize).toBe('medium')
    expect(settings.version).toBe(4)
    expect(settings.ai.preset).toBe('deepseek')
  })

  it('clamps widget opacity and keeps arbitrary widget modes invalid-safe', () => {
    const settings = normalizeSettings({ widget: { opacity: 2, mode: 'nope' } })
    expect(settings.widget.opacity).toBe(1)
    expect(settings.widget.mode).toBe('pinned')
  })

  it('migrates v0.2 widget mode and keeps the new display options', () => {
    const settings = normalizeSettings({
      widget: { mode: 'recent', display: 'collapsed', collapsedStyle: 'icon', defaultView: 'all' }
    })
    expect(settings.widget.defaultView).toBe('all')
    expect(settings.widget.display).toBe('collapsed')
    expect(settings.widget.collapsedStyle).toBe('icon')
    const migrated = normalizeSettings({ widget: { mode: 'recent' } })
    expect(migrated.widget.defaultView).toBe('recent')
  })

  it('keeps valid custom values and source overrides', () => {
    const settings = normalizeSettings({
      theme: 'light',
      density: 'compact',
      accentColor: 'warm',
      cardSize: 'list',
      sources: { overrides: { 'edge:Default': false, bad: 'yes' } },
      ai: { preset: 'ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen', taxonomy: ['A', 'B'] }
    })
    expect(settings.theme).toBe('light')
    expect(settings.density).toBe('compact')
    expect(settings.accentColor).toBe('warm')
    expect(settings.cardSize).toBe('list')
    expect(settings.sources.overrides).toEqual({ 'edge:Default': false })
    expect(settings.ai.preset).toBe('ollama')
    expect(settings.ai.taxonomy).toEqual(['A', 'B'])
  })

  it('normalizes new scale, card size and widget theme controls', () => {
    const settings = normalizeSettings({
      uiScale: 9,
      iconScale: 0.5,
      cardSize: 'tiny',
      widget: { theme: 'purple', iconSize: 'huge' }
    })
    expect(settings.uiScale).toBe(1.25)
    expect(settings.iconScale).toBe(0.85)
    expect(settings.cardSize).toBe('large')
    expect(settings.widget.theme).toBe('system')
    expect(settings.widget.iconSize).toBe('medium')
    const valid = normalizeSettings({ uiScale: 1.1, iconScale: 1.2, cardSize: 'small', widget: { theme: 'paper', iconSize: 'large' } })
    expect(valid.uiScale).toBe(1.1)
    expect(valid.iconScale).toBe(1.2)
    expect(valid.cardSize).toBe('small')
    expect(valid.widget.theme).toBe('paper')
    expect(valid.widget.iconSize).toBe('large')
  })

  it('never exposes the encrypted key to the renderer', () => {
    const settings = normalizeSettings({ ai: { apiKeyEncrypted: 'enc:secret' } })
    const view = sanitizeForRenderer(settings)
    expect(view.ai.hasKey).toBe(true)
    expect('apiKeyEncrypted' in view.ai).toBe(false)
  })
})
