# dsh-web-stack

Explicit DeepSeek Harness tools for a local SearXNG + Crawl4AI stack:

- `searxng_search` — searches the configured local SearXNG instance and returns ranked sources with snippets.
- `crawl4ai_fetch` — reads a URL through the local Crawl4AI service (including JS-rendered pages) and returns Markdown.

The plugin also registers the `searxng` and `crawl4ai` providers in `ctx.web` (`@deepseek-ai/dsh-web`), but denies the generic `web_search` and `web_fetch` tools for every agent so the model uses the explicit stack instead of falling back to built-in tool names. `markitdown` remains a separate converter for PDF/DOCX/XLSX/PPTX files, not for ordinary web pages.

## Bundle row

`cordis.patch.yml` inserts the `web-stack` row. The profile patch should also select the providers:

```yaml
- id: web
  name: '@deepseek-ai/dsh-web'
  config:
    searchProvider: searxng
    fetchProvider: crawl4ai
- id: web-stack
  name: dsh-web-stack
  config:
    searxngURL: http://127.0.0.1:8888
    crawl4aiURL: http://127.0.0.1:11235/md
```

## Local services

- SearXNG: `http://127.0.0.1:8888/search?q=<query>&format=json`
- Crawl4AI: `http://127.0.0.1:11235/health` and `POST /md` with `{"url":"https://example.com"}`

Configuration: `searxngURL`, `searxngEngines`, `searxngTimeoutMs`, `crawl4aiURL`, `crawl4aiTimeoutMs`, `fetchMaxChars`.

## Verify

```sh
npm test
npm run check
```

Requires DSH 0.3.x (`@deepseek-ai/dsh-web` 0.3.0-rc.4, `@deepseek-ai/schemastery` 3.20.x).
