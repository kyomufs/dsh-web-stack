import { WebError } from '@deepseek-ai/dsh-web'

function validateEndpoint(value) {
  let url
  try {
    url = new URL(value)
  } catch (error) {
    throw new WebError(`invalid Crawl4AI URL "${value}"`, 'WEB_PROVIDER_MISCONFIGURED', { cause: error })
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new WebError(`unsupported Crawl4AI URL scheme "${url.protocol}"`, 'WEB_PROVIDER_MISCONFIGURED')
  }
  return url
}

function validateTimeout(value, label) {
  if (!Number.isFinite(value) || value <= 0 || value > 2_147_483_647) {
    throw new WebError(`${label} must be a positive finite number up to 2147483647`, 'WEB_PROVIDER_MISCONFIGURED')
  }
}

function validateMaxChars(value) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new WebError('fetchMaxChars must be a positive integer', 'WEB_PROVIDER_MISCONFIGURED')
  }
}

function abortSignal(signal, timeoutMs) {
  const timeout = AbortSignal.timeout(timeoutMs)
  return signal === undefined ? timeout : AbortSignal.any([signal, timeout])
}

function fetchError(error, signal) {
  if (error instanceof WebError) return error
  if (error?.name === 'TimeoutError') return new WebError('Crawl4AI fetch timed out', 'WEB_FETCH_TIMEOUT', { cause: error })
  if (error?.name === 'AbortError' || signal?.aborted) return new WebError('web fetch aborted', 'WEB_ABORTED', { cause: error })
  return new WebError(`Crawl4AI request failed: ${error?.message ?? String(error)}`, 'WEB_PROVIDER_ERROR', { cause: error })
}

export class Crawl4AIFetchProvider {
  constructor(options) {
    this.endpoint = validateEndpoint(options.endpoint)
    validateTimeout(options.timeoutMs, 'crawl4aiTimeoutMs')
    validateMaxChars(options.maxChars)
    this.timeoutMs = options.timeoutMs
    this.maxChars = options.maxChars
    this.id = 'crawl4ai'
    this.title = 'Crawl4AI'
    this.description = {
      en: 'Periodic page fetch through a local Crawl4AI service. Renders JavaScript pages and returns Markdown.',
      ru: 'Локальный Crawl4AI: открывает страницу, рендерит JavaScript и возвращает Markdown.',
    }
  }

  available() {
    return true
  }

  async fetch(request, signal) {
    if (signal?.aborted) throw new WebError('web fetch aborted', 'WEB_ABORTED')
    let target
    try {
      target = new URL(request.url)
    } catch (error) {
      throw new WebError(`invalid URL: ${request.url}`, 'WEB_INVALID_URL', { cause: error })
    }
    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
      throw new WebError(`unsupported URL scheme "${target.protocol}" (only http and https are allowed)`, 'WEB_INVALID_URL')
    }

    let response
    try {
      response = await fetch(this.endpoint, {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'dsh-web-stack/0.1' },
        body: JSON.stringify({ url: target.href, timeout_ms: Math.max(1000, this.timeoutMs - 2000) }),
        signal: abortSignal(signal, this.timeoutMs),
      })
    } catch (error) {
      throw fetchError(error, signal)
    }
    if (!response.ok) {
      let detail = ''
      try {
        const body = await response.json()
        detail = typeof body.detail === 'string' ? `: ${body.detail}` : ''
      } catch {
        detail = ''
      }
      throw new WebError(`Crawl4AI returned HTTP ${response.status}${detail}`, 'WEB_PROVIDER_ERROR')
    }

    let data
    try {
      data = await response.json()
    } catch (error) {
      throw new WebError('Crawl4AI returned invalid JSON', 'WEB_PROVIDER_ERROR', { cause: error })
    }
    if (data === null || typeof data !== 'object') {
      throw new WebError('Crawl4AI returned an invalid response', 'WEB_PROVIDER_ERROR')
    }

    const rawStatusCode = Number(data.status_code)
    const statusCode = Number.isInteger(rawStatusCode) && rawStatusCode > 0 ? rawStatusCode : (data.success === true ? 200 : 0)
    if (statusCode === 0) {
      throw new WebError(`Crawl4AI failed: ${data.error ?? 'unknown error'}`, 'WEB_PROVIDER_ERROR')
    }

    const rawMarkdown = typeof data.markdown === 'string' ? data.markdown : ''
    const truncated = rawMarkdown.length > this.maxChars
    const content = truncated ? rawMarkdown.slice(0, this.maxChars) : rawMarkdown
    const finalURL = typeof data.url === 'string' && data.url.length > 0 ? data.url : target.href
    return {
      url: finalURL,
      statusCode,
      body: { kind: 'text', content },
      truncated,
    }
  }
}
