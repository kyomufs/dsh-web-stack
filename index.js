import z from '@deepseek-ai/schemastery'
import { Crawl4AIFetchProvider } from './lib/crawl4ai.js'
import { SearxngSearchProvider } from './lib/searxng.js'

export const name = 'dsh-web-stack'
export const inject = ['web']

export const Config = z.object({
  searxngURL: z.string().description('SearXNG base URL; /search?format=json is appended').default('http://127.0.0.1:8888'),
  searxngEngines: z.string().description('Optional comma-separated SearXNG engines; empty uses instance defaults').default(''),
  searxngTimeoutMs: z.number().step(1).min(1).default(45_000),
  crawl4aiURL: z.string().description('Crawl4AI POST /md endpoint').default('http://127.0.0.1:11235/md'),
  crawl4aiTimeoutMs: z.number().step(1).min(1).default(90_000),
  fetchMaxChars: z.number().step(1).min(1).default(120_000),
})

export function apply(ctx, config) {
  const search = new SearxngSearchProvider({
    baseURL: config.searxngURL,
    engines: config.searxngEngines,
    timeoutMs: config.searxngTimeoutMs,
  })
  const fetchProvider = new Crawl4AIFetchProvider({
    endpoint: config.crawl4aiURL,
    timeoutMs: config.crawl4aiTimeoutMs,
    maxChars: config.fetchMaxChars,
  })
  ctx.web.registerSearchProvider(search)
  ctx.web.registerFetchProvider(fetchProvider)
}
