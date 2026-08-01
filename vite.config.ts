import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import officialSourceHosts from './electron/official-source-hosts.json'

const allowedOfficialHosts = new Set(officialSourceHosts.hosts)
const isAllowedOfficialUrl = (target: URL) => target.protocol === 'https:' && !target.username && !target.password && !target.port && allowedOfficialHosts.has(target.hostname.toLowerCase())

const officialSourcePlugin = () => ({
  name: 'official-source-dev-proxy',
  configureServer(server: import('vite').ViteDevServer) {
    server.middlewares.use('/__official-source', async (request, response) => {
      try {
        const rawTarget = new URL(request.url || '/', 'http://localhost').searchParams.get('url')
        if (!rawTarget) throw new Error('Missing source URL')
        const target = new URL(rawTarget)
        if (!isAllowedOfficialUrl(target)) throw new Error('Source host is not allowlisted')
        const upstream = await fetch(target, { headers: { 'user-agent': 'GlobalPathFinder/0.1 (+education-planning; respects source terms)' }, redirect: 'follow' })
        const finalUrl = new URL(upstream.url)
        if (!isAllowedOfficialUrl(finalUrl)) throw new Error('Source redirected outside the verified allowlist')
        const body = (await upstream.text()).slice(0, 1_500_000)
        response.statusCode = upstream.ok ? 200 : upstream.status
        response.setHeader('Content-Type', 'application/json; charset=utf-8')
        response.end(JSON.stringify({ url: finalUrl.toString(), status: upstream.status, fetchedAt: new Date().toISOString(), text: body, lastModified: upstream.headers.get('last-modified') || undefined, etag: upstream.headers.get('etag') || undefined }))
      } catch (error) {
        response.statusCode = 502
        response.setHeader('Content-Type', 'application/json; charset=utf-8')
        response.end(JSON.stringify({ error: error instanceof Error ? error.message : 'Official source unavailable' }))
      }
    })
  },
})

export default defineConfig({
  plugins: [react(), officialSourcePlugin()],
  base: './',
  server: {
    port: 5173,
    strictPort: true,
    // The 170 MB source snapshots generate compact runtime shards before Vite
    // starts. Watching those source files made a data refresh restart Vite and
    // rescan the entire corpus, eventually exhausting memory during interviews.
    watch: { ignored: [
      '**/src/data/*.verified.json',
      '**/src/data/generated/**',
      '**/public/data/evidence/**',
      '**/docs/catalog-evidence/**',
      '**/electron/official-source-hosts.json',
    ] },
  },
})
