import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'

import { WebError } from '@deepseek-ai/dsh-web'
import { apply } from '../index.js'
import { Crawl4AIFetchProvider } from '../lib/crawl4ai.js'
import { SearxngSearchProvider } from '../lib/searxng.js'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

test('SearXNG provider maps results to WebSearchSource', async () => {
  let requested = ''
  globalThis.fetch = async (url) => {
    requested = String(url)
    return new Response(JSON.stringify({
      results: [
        { url: 'https://example.com/a', title: 'A', content: 'snippet a' },
        { url: 'javascript:alert(1)', title: 'bad' },
        { url: 'https://example.com/b', content: 'snippet b' },
      ],
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  const provider = new SearxngSearchProvider({
    baseURL: 'http://127.0.0.1:8888',
    engines: 'bing',
    timeoutMs: 1000,
  })
  const result = await provider.search({ query: 'hello world' })
  assert.ok(requested.startsWith('http://127.0.0.1:8888/search?'))
  assert.match(requested, /format=json/)
  assert.match(requested, /q=hello\+world/)
  assert.match(requested, /engines=bing/)
  assert.equal(result.truncated, false)
  assert.deepEqual(result.sources, [
    { url: 'https://example.com/a', title: 'A', snippet: 'snippet a' },
    { url: 'https://example.com/b', snippet: 'snippet b' },
  ])
})

test('SearXNG provider maps transport failures to WebError', async () => {
  globalThis.fetch = async () => { throw new TypeError('connection refused') }
  const provider = new SearxngSearchProvider({
    baseURL: 'http://127.0.0.1:8888',
    engines: '',
    timeoutMs: 1000,
  })
  await assert.rejects(
    () => provider.search({ query: 'x' }),
    error => error instanceof WebError && error.code === 'WEB_PROVIDER_ERROR',
  )
  await assert.rejects(
    () => provider.search({ query: 'x' }, AbortSignal.abort()),
    error => error instanceof WebError && error.code === 'WEB_ABORTED',
  )
})

test('Crawl4AI provider returns Markdown text and honors maxChars', async () => {
  let received
  globalThis.fetch = async (url, init) => {
    received = { url: String(url), body: JSON.parse(init.body) }
    return new Response(JSON.stringify({
      url: 'https://example.com/final',
      status_code: 200,
      markdown: '# Title\n\nHello world',
      success: true,
      error: '',
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  const provider = new Crawl4AIFetchProvider({
    endpoint: 'http://127.0.0.1:11235/md',
    timeoutMs: 5000,
    maxChars: 1000,
  })
  const result = await provider.fetch({ url: 'https://example.com/start' })
  assert.equal(received.url, 'http://127.0.0.1:11235/md')
  assert.equal(received.body.url, 'https://example.com/start')
  assert.equal(received.body.timeout_ms, 3000)
  assert.deepEqual(result, {
    url: 'https://example.com/final',
    statusCode: 200,
    body: { kind: 'text', content: '# Title\n\nHello world' },
    truncated: false,
  })

  globalThis.fetch = async () => new Response(JSON.stringify({
    status_code: 200,
    markdown: 'x'.repeat(12),
    success: true,
  }), { status: 200, headers: { 'content-type': 'application/json' } })
  const small = new Crawl4AIFetchProvider({ endpoint: 'http://127.0.0.1:11235/md', timeoutMs: 5000, maxChars: 5 })
  const cut = await small.fetch({ url: 'https://example.com/' })
  assert.equal(cut.body.content, 'xxxxx')
  assert.equal(cut.truncated, true)
})

test('Crawl4AI provider rejects invalid targets and upstream failures', async () => {
  const provider = new Crawl4AIFetchProvider({
    endpoint: 'http://127.0.0.1:11235/md',
    timeoutMs: 5000,
    maxChars: 1000,
  })
  await assert.rejects(
    () => provider.fetch({ url: 'file:///etc/passwd' }),
    error => error instanceof WebError && error.code === 'WEB_INVALID_URL',
  )
  globalThis.fetch = async () => new Response(JSON.stringify({ detail: 'crawl failed: boom' }), { status: 502, headers: { 'content-type': 'application/json' } })
  await assert.rejects(
    () => provider.fetch({ url: 'https://example.com/' }),
    error => error instanceof WebError && error.code === 'WEB_PROVIDER_ERROR',
  )
  await assert.rejects(
    () => provider.fetch({ url: 'https://example.com/' }, AbortSignal.abort()),
    error => error instanceof WebError && error.code === 'WEB_ABORTED',
  )
})

test('apply registers both native web providers', () => {
  const search = []
  const fetch = []
  const ctx = { web: {
    registerSearchProvider: provider => { search.push(provider); return () => {} },
    registerFetchProvider: provider => { fetch.push(provider); return () => {} },
  } }
  apply(ctx, {
    searxngURL: 'http://127.0.0.1:8888',
    searxngEngines: '',
    searxngTimeoutMs: 45000,
    crawl4aiURL: 'http://127.0.0.1:11235/md',
    crawl4aiTimeoutMs: 90000,
    fetchMaxChars: 120000,
  })
  assert.deepEqual(search.map(p => [p.id, p.available()]), [['searxng', true]])
  assert.deepEqual(fetch.map(p => [p.id, p.available()]), [['crawl4ai', true]])
})
