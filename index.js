import z from '@deepseek-ai/schemastery'
import { Crawl4AIFetchProvider } from './lib/crawl4ai.js'
import { SearxngSearchProvider } from './lib/searxng.js'
import { createWebTools } from './lib/tools.js'

export const name = 'dsh-web-stack'
export const inject = ['web', 'tools', 'agents']

const BUILTIN_WEB_TOOLS = ['web_search', 'web_fetch']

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

  const tools = createWebTools({
    searchProvider: search,
    fetchProvider,
    timeoutMs: { searxng: config.searxngTimeoutMs, crawl4ai: config.crawl4aiTimeoutMs },
  })
  ctx.effect(() => ctx.tools.register(tools.search), 'dsh-web-stack: searxng_search')
  ctx.effect(() => ctx.tools.register(tools.fetch), 'dsh-web-stack: crawl4ai_fetch')

  // The explicit tools replace the generic names. Hide the latter for every
  // agent so the model cannot quietly fall back to a different fetch path.
  const masks = new Map()
  const attach = (agent) => {
    if (masks.has(agent)) return
    masks.set(agent, agent.ctx.tools.restrict({ deny: BUILTIN_WEB_TOOLS }))
  }
  ctx.on('agent/created', ({ agent }) => {
    attach(agent)
    return undefined
  }, { global: true })
  ctx.on('agent/disposed', ({ agent }) => {
    const dispose = masks.get(agent)
    masks.delete(agent)
    dispose?.()
  }, { global: true })
  ctx.effect(() => () => {
    for (const dispose of masks.values()) dispose()
    masks.clear()
  }, 'dsh-web-stack: hide built-in web tools')
  for (const agent of ctx.agents.list()) attach(agent)
}
