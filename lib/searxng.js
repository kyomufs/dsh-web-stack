import { WebError } from '@deepseek-ai/dsh-web'

function validateBaseURL(value) {
  let url
  try {
    url = new URL(value)
  } catch (error) {
    throw new WebError(`invalid SearXNG URL "${value}"`, 'WEB_PROVIDER_MISCONFIGURED', { cause: error })
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new WebError(`unsupported SearXNG URL scheme "${url.protocol}"`, 'WEB_PROVIDER_MISCONFIGURED')
  }
  return url
}

function validateTimeout(value, label) {
  if (!Number.isFinite(value) || value <= 0 || value > 2_147_483_647) {
    throw new WebError(`${label} must be a positive finite number up to 2147483647`, 'WEB_PROVIDER_MISCONFIGURED')
  }
}

function abortSignal(signal, timeoutMs) {
  const timeout = AbortSignal.timeout(timeoutMs)
  return signal === undefined ? timeout : AbortSignal.any([signal, timeout])
}

function searchError(error, signal) {
  if (error instanceof WebError) return error
  if (error?.name === 'TimeoutError') return new WebError('SearXNG search timed out', 'WEB_PROVIDER_ERROR', { cause: error })
  if (error?.name === 'AbortError' || signal?.aborted) return new WebError('web search aborted', 'WEB_ABORTED', { cause: error })
  return new WebError(`SearXNG request failed: ${error?.message ?? String(error)}`, 'WEB_PROVIDER_ERROR', { cause: error })
}

export class SearxngSearchProvider {
  constructor(options) {
    this.baseURL = validateBaseURL(options.baseURL)
    validateTimeout(options.timeoutMs, 'searxngTimeoutMs')
    this.timeoutMs = options.timeoutMs
    this.engines = options.engines.trim()
    this.id = 'searxng'
    this.title = 'SearXNG'
    this.description = {
      en: 'Local SearXNG metasearch. Used by the explicit searxng_search tool; follow with crawl4ai_fetch for page content.',
      ru: 'Локальный метапоиск SearXNG. Используется инструментом searxng_search; для чтения страницы используйте crawl4ai_fetch.',
    }
  }

  available() {
    return true
  }

  async search(request, signal) {
    if (signal?.aborted) throw new WebError('web search aborted', 'WEB_ABORTED')
    const url = new URL('/search', this.baseURL)
    url.searchParams.set('q', request.query)
    url.searchParams.set('format', 'json')
    if (this.engines.length > 0) url.searchParams.set('engines', this.engines)

    let response
    try {
      response = await fetch(url, {
        headers: { accept: 'application/json', 'user-agent': 'dsh-web-stack/0.1' },
        signal: abortSignal(signal, this.timeoutMs),
      })
    } catch (error) {
      throw searchError(error, signal)
    }
    if (!response.ok) {
      throw new WebError(`SearXNG returned HTTP ${response.status}`, 'WEB_PROVIDER_ERROR')
    }

    let data
    try {
      data = await response.json()
    } catch (error) {
      throw new WebError('SearXNG returned invalid JSON', 'WEB_PROVIDER_ERROR', { cause: error })
    }
    if (data === null || typeof data !== 'object' || !Array.isArray(data.results)) {
      throw new WebError('SearXNG response has no results array', 'WEB_PROVIDER_ERROR')
    }

    const sources = []
    for (const item of data.results) {
      if (item === null || typeof item !== 'object' || typeof item.url !== 'string' || item.url.length === 0) continue
      let parsed
      try {
        parsed = new URL(item.url)
      } catch {
        continue
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue
      const source = { url: parsed.href }
      if (typeof item.title === 'string' && item.title.length > 0) source.title = item.title
      if (typeof item.content === 'string' && item.content.length > 0) source.snippet = item.content
      if (typeof item.publishedDate === 'string' && item.publishedDate.length > 0) source.publishedAt = item.publishedDate
      sources.push(source)
    }
    return { sources, truncated: false }
  }
}
