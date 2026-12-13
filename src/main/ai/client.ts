export interface ChatConfig {
  baseUrl: string
  model: string
  temperature: number
  apiKey?: string
  jsonMode: boolean
  timeoutMs?: number
}

interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function chat(config: ChatConfig, messages: ChatMessage[]): Promise<string> {
  const base = config.baseUrl.replace(/\/+$/, '')
  const url = `${base}/chat/completions`
  const timeoutMs = config.timeoutMs ?? 60000
  let lastError: unknown

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          ...(config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {})
        },
        body: JSON.stringify({
          model: config.model,
          messages,
          temperature: config.temperature,
          ...(config.jsonMode ? { response_format: { type: 'json_object' } } : {}),
          stream: false
        })
      })
      if (!response.ok) {
        const text = (await response.text().catch(() => '')).slice(0, 500)
        if ((response.status === 429 || response.status >= 500) && attempt === 0) {
          lastError = new Error(`AI 服务返回 ${response.status}：${text}`)
          await sleep(1500)
          continue
        }
        throw new Error(`AI 服务返回 ${response.status}：${text || response.statusText}`)
      }
      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>
      }
      const content = payload.choices?.[0]?.message?.content
      if (!content) throw new Error('AI 服务没有返回内容')
      return content
    } catch (error) {
      lastError = error
      if (attempt === 0 && error instanceof Error && /abort/i.test(error.message)) {
        throw new Error('AI 请求超时')
      }
      if (attempt === 0) {
        await sleep(800)
        continue
      }
    } finally {
      clearTimeout(timer)
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError))
}
