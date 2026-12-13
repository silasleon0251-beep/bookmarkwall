import crypto from 'node:crypto'
import { safeStorage } from 'electron'
import type { AiConfigView, AiProgressEvent, AiSuggestion, AiPreset, BookmarkItem, SourceInfo } from '@shared/types'
import { AI_PRESETS, DEFAULT_TAXONOMY } from '@shared/defaults'
import { aiResponseSchema } from '@shared/schema'
import type { SettingsStore } from '../store/settings'
import { chat } from './client'
import { logWarn } from '../logger'

const PROMPT_VERSION = 1
const BATCH_SIZE = 10
const BATCH_CONCURRENCY = 2

export interface AiConfigPatch {
  preset?: AiPreset
  baseUrl?: string
  model?: string
  temperature?: number
  autoApply?: boolean
  taxonomy?: string[]
  apiKey?: string
  clearKey?: boolean
}

function encryptKey(key: string): string {
  if (safeStorage.isEncryptionAvailable()) {
    return `enc:${safeStorage.encryptString(key).toString('base64')}`
  }
  return `plain:${Buffer.from(key, 'utf8').toString('base64')}`
}

function decryptKey(value: string): string {
  if (value.startsWith('enc:')) {
    try {
      return safeStorage.decryptString(Buffer.from(value.slice(4), 'base64'))
    } catch {
      return ''
    }
  }
  if (value.startsWith('plain:')) {
    return Buffer.from(value.slice(6), 'base64').toString('utf8')
  }
  return ''
}

function contentHash(item: BookmarkItem): string {
  return crypto
    .createHash('sha1')
    .update([item.title, item.domain, item.entries.map((entry) => entry.folderPath.join('/')).join('|'), PROMPT_VERSION].join('\u0000'))
    .digest('hex')
}

export class AiService {
  private cache = new Map<string, AiSuggestion>()
  private cancelled = false
  private running = false

  constructor(
    private settings: SettingsStore,
    private onProgress: (event: AiProgressEvent) => void
  ) {}

  private get aiSettings() {
    return this.settings.get().ai
  }

  private get apiKey(): string {
    const encrypted = this.aiSettings.apiKeyEncrypted
    return encrypted ? decryptKey(encrypted) : ''
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey) || this.aiSettings.preset === 'ollama'
  }

  view(): AiConfigView {
    const ai = this.aiSettings
    return {
      preset: ai.preset,
      baseUrl: ai.baseUrl,
      model: ai.model,
      temperature: ai.temperature,
      autoApply: ai.autoApply,
      taxonomy: ai.taxonomy,
      hasKey: Boolean(ai.apiKeyEncrypted)
    }
  }

  setConfig(patch: AiConfigPatch): AiConfigView {
    const current = this.aiSettings
    const preset = patch.preset ?? current.preset
    const presetDefaults = AI_PRESETS[preset]
    const nextBase = patch.baseUrl ?? (patch.preset ? presetDefaults.baseUrl : current.baseUrl)
    const nextModel = patch.model ?? (patch.preset ? presetDefaults.model : current.model)
    const aiPatch: Record<string, unknown> = {
      preset,
      baseUrl: nextBase,
      model: nextModel,
      temperature: patch.temperature ?? current.temperature,
      autoApply: patch.autoApply ?? current.autoApply,
      taxonomy:
        patch.taxonomy?.map((tag) => tag.trim()).filter(Boolean) ??
        (current.taxonomy.length > 0 ? current.taxonomy : DEFAULT_TAXONOMY)
    }
    if (patch.clearKey) {
      aiPatch.apiKeyEncrypted = ''
    } else if (patch.apiKey !== undefined && patch.apiKey.trim()) {
      aiPatch.apiKeyEncrypted = encryptKey(patch.apiKey.trim())
    }
    this.settings.set({ ai: aiPatch }, { allowAiKey: true })
    this.cache.clear()
    return this.view()
  }

  async test(): Promise<string> {
    if (!this.isConfigured()) throw new Error('请先填写 API Key')
    const content = await chat(
      {
        baseUrl: this.aiSettings.baseUrl,
        model: this.aiSettings.model,
        temperature: 0,
        apiKey: this.apiKey || undefined,
        jsonMode: false,
        timeoutMs: 30000
      },
      [{ role: 'user', content: '请只回复两个字母：OK' }]
    )
    return content.trim().slice(0, 100)
  }

  cancel(): void {
    this.cancelled = true
  }

  isRunning(): boolean {
    return this.running
  }

  async classify(items: BookmarkItem[], sources: SourceInfo[]): Promise<AiSuggestion[]> {
    if (!this.isConfigured()) throw new Error('请先在设置中配置 AI 服务')
    if (this.running) throw new Error('已有 AI 任务在进行')
    this.running = true
    this.cancelled = false
    const total = items.length
    let done = 0
    const results: AiSuggestion[] = []
    const model = this.aiSettings.model
    const now = new Date().toISOString()

    const pending = items.filter((item) => !this.cache.has(contentHash(item)))
    for (const item of items) {
      if (this.cache.has(contentHash(item))) {
        const cached = this.cache.get(contentHash(item))
        if (cached) {
          results.push(cached)
          done += 1
        }
      }
    }
    const batches: BookmarkItem[][] = []
    for (let index = 0; index < pending.length; index += BATCH_SIZE) {
      batches.push(pending.slice(index, index + BATCH_SIZE))
    }

    this.onProgress({ done: 0, total, finished: false })

    const classifyBatch = async (batch: BookmarkItem[]): Promise<void> => {
      if (this.cancelled) return
      try {
        const content = await chat(
          {
            baseUrl: this.aiSettings.baseUrl,
            model,
            temperature: this.aiSettings.temperature,
            apiKey: this.apiKey || undefined,
            jsonMode: this.aiSettings.preset !== 'ollama',
            timeoutMs: 60000
          },
          buildMessages(batch, this.aiSettings.taxonomy, sources)
        )
        const parsed = parseResponse(content, this.aiSettings.taxonomy)
        for (const item of batch) {
          const match = parsed.find((entry) => entry.id === item.key)
          if (!match) continue
          const suggestion: AiSuggestion = {
            key: item.key,
            category: match.category,
            tags: match.tags,
            summary: match.summary,
            model,
            at: now
          }
          results.push(suggestion)
          this.cache.set(contentHash(item), suggestion)
          done += 1
        }
      } catch (error) {
        logWarn('ai batch failed', { error: error instanceof Error ? error.message : String(error) })
        this.onProgress({ done, total, error: error instanceof Error ? error.message : 'AI 请求失败' })
      }
      this.onProgress({ done, total, finished: false })
    }

    try {
      for (let index = 0; index < batches.length; index += BATCH_CONCURRENCY) {
        if (this.cancelled) break
        const group = batches.slice(index, index + BATCH_CONCURRENCY)
        await Promise.all(group.map((batch) => classifyBatch(batch)))
      }
    } finally {
      this.running = false
      this.onProgress({ done, total, finished: true, cancelled: this.cancelled })
    }
    return results
  }

  clearCache(): void {
    this.cache.clear()
  }
}

function buildMessages(
  batch: BookmarkItem[],
  taxonomy: string[],
  sources: SourceInfo[]
): Array<{ role: 'system' | 'user'; content: string }> {
  const sourceLabel = new Map(sources.map((source) => [source.id, source.label]))
  const payload = batch.map((item) => ({
    id: item.key,
    title: item.title.slice(0, 160),
    domain: item.domain,
    folders: item.entries
      .slice(0, 3)
      .map((entry) => `${sourceLabel.get(entry.sourceId) ?? entry.sourceLabel} / ${entry.folderPath.join(' / ')}`)
      .join('；'),
    existingTags: item.local.tags.slice(0, 8)
  }))
  return [
    {
      role: 'system',
      content: [
        '你是一个中文书签分类助手。',
        `只能从以下分类中选择一个：${taxonomy.join('、')}。`,
        '为每个条目生成 1 个分类、最多 5 个简短标签、不超过 40 个字的摘要。',
        '只输出严格 JSON，不要 Markdown，不要解释。',
        'JSON 格式：{"results":[{"id":"原样返回的 id","category":"分类","tags":["标签"],"summary":"摘要"}]}'
      ].join('\n')
    },
    {
      role: 'user',
      content: JSON.stringify({ items: payload })
    }
  ]
}

function parseResponse(
  content: string,
  taxonomy: string[]
): Array<{ id: string; category: string; tags: string[]; summary: string }> {
  const cleaned = content
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
    .trim()
  let parsed: unknown
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')
    if (start < 0 || end <= start) throw new Error('AI 返回的不是合法 JSON')
    parsed = JSON.parse(cleaned.slice(start, end + 1))
  }
  const normalized = aiResponseSchema.safeParse(Array.isArray(parsed) ? { results: parsed } : parsed)
  if (!normalized.success) throw new Error('AI 返回结构不符合要求')
  const allowed = new Set(taxonomy)
  return normalized.data.results.map((entry) => ({
    id: String(entry.id),
    category: allowed.has(entry.category) ? entry.category : '其他',
    tags: [...new Set(entry.tags.map((tag) => tag.trim()).filter(Boolean))].slice(0, 5),
    summary: entry.summary.trim().slice(0, 80)
  }))
}
