# dsh-web-stack

Native DeepSeek Harness web providers so the model gets the standard tools:

- `web_search` — searches the configured local SearXNG instance (`searxng` provider).
- `web_fetch` — reads a URL through the local Crawl4AI service (`crawl4ai` provider), including JS-rendered pages, and returns Markdown.

It registers into `ctx.web` (`@deepseek-ai/dsh-web`), so it works with the built-in `@deepseek-ai/dsh-tool-web` tools and does not need an MCP proxy. `markitdown` remains a separate converter for PDF/DOCX/XLSX/PPTX files, not for ordinary web pages.

## Bundle row

`cordis.patch.yml` inserts the `web-stack` row. Select its providers in the profile patch:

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
