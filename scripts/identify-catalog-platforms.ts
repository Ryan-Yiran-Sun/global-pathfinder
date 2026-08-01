import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../src/data/schools'
import { programCatalogCoverageForSchool, programIdentitiesForSchool } from '../src/data/programIdentities'
import { catalogLinkCandidates, classifyCatalogPlatform, type CatalogPlatformFamily } from './lib/catalog-platform-identification'
import { writeJsonAtomic } from './lib/atomic-json'

type PlatformRecord = {
  schoolId: string
  schoolName: string
  country: string
  status: 'adapter-ready' | 'review-required' | 'unresolved'
  family: CatalogPlatformFamily | null
  confidence: number
  reusableAdapter: string | null
  evidenceUrl: string | null
  evidencePath: string | null
  signals: string[]
  catalogLinkCandidates: string[]
  checkedAt: string
  fetchStatus: 'cached' | 'fetched' | 'failed'
  accessMethod?: 'direct-official-page' | 'read-only-render-of-official-page'
  failureReason?: string
}
type PlatformSnapshot = { generatedAt: string; checkedAt: string; methodology: string; summary: Record<string, unknown>; records: PlatformRecord[] }

const root = process.cwd()
const outputPath = resolve(root, 'docs/catalog-platform-identification.json')
const evidenceDirectory = resolve(root, 'docs/catalog-platform-evidence/pages')
const checkedAt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const only = process.argv.find(argument => argument.startsWith('--school='))?.slice('--school='.length)
const country = process.argv.find(argument => argument.startsWith('--country='))?.slice('--country='.length)
const refresh = process.argv.includes('--refresh')
const retryUnresolved = process.argv.includes('--retry-unresolved')
const includeQueued = process.argv.includes('--include-queued')
const reclassifyCached = process.argv.includes('--reclassify-cache')
const concurrency = Math.max(1, Math.min(24, Number(process.argv.find(argument => argument.startsWith('--concurrency='))?.slice('--concurrency='.length) || 12)))
const perHostConcurrency = Math.max(1, Math.min(4, Number(process.argv.find(argument => argument.startsWith('--per-host='))?.slice('--per-host='.length) || 2)))

const canonical = (value: string) => { const url = new URL(value); url.hash = ''; return url.toString() }
const evidenceFilename = (url: string) => `${createHash('sha1').update(canonical(url)).digest('hex')}.html`
const evidenceHeader = (url: string) => `<!-- URL: ${canonical(url)} -->\n`
const parseEvidenceUrl = (html: string) => html.match(/^<!-- URL: (https?:\/\/\S+) -->/m)?.[1] || null
const multiPartSuffixes = new Set(['ac.uk', 'co.uk', 'edu.au', 'edu.hk', 'edu.sg', 'ac.nz', 'ac.jp', 'ac.kr', 'com.hk', 'org.hk'])
const registrableDomain = (value: string) => {
  const labels = new URL(value).hostname.replace(/^www\./, '').split('.')
  const suffix = labels.slice(-2).join('.')
  return labels.slice(-(multiPartSuffixes.has(suffix) ? 3 : 2)).join('.')
}
const request = async (url: string) => {
  try {
    const response = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'GlobalPathFinderPlatformMaintainer/1.0 (+educational catalog maintenance)', Accept: 'text/html,application/xhtml+xml' }, signal: AbortSignal.timeout(35_000) })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const html = await response.text()
    if (html.length < 1_000) throw new Error(`Official response was unexpectedly short (${html.length} bytes)`)
    return { url: response.url || url, html, accessMethod: 'direct-official-page' as const }
  } catch (directError) {
    const rendered = await fetch(`https://r.jina.ai/${url}`, { headers: { 'User-Agent': 'GlobalPathFinderPlatformMaintainer/1.0' }, signal: AbortSignal.timeout(45_000) })
    if (!rendered.ok) throw new Error(`Direct official read and read-only render failed (${String(directError)}; render HTTP ${rendered.status})`, { cause: directError })
    const html = await rendered.text()
    if (html.length < 1_000 || !html.includes('URL Source:')) throw new Error('Read-only render did not preserve an official source identity', { cause: directError })
    return { url, html, accessMethod: 'read-only-render-of-official-page' as const }
  }
}

const main = async () => {
  await mkdir(evidenceDirectory, { recursive: true })
  const previous = await readFile(outputPath, 'utf8').then(value => JSON.parse(value) as PlatformSnapshot).catch(() => null)
  const cacheByUrl = new Map<string, { path: string; html: string }>()
  for (const filename of await readdir(evidenceDirectory)) {
    if (!filename.endsWith('.html')) continue
    const path = resolve(evidenceDirectory, filename)
    const html = await readFile(path, 'utf8')
    const url = parseEvidenceUrl(html)
    if (url) cacheByUrl.set(canonical(url), { path: `docs/catalog-platform-evidence/pages/${filename}`, html })
  }

  const previousBySchool = new Map((previous?.records || []).map(record => [record.schoolId, record]))
  const targets = allSchools.filter(school => {
    if (programCatalogCoverageForSchool(school.id)?.status === 'complete') return false
    if (only && school.id !== only && school.name.toLowerCase() !== only.toLowerCase()) return false
    if (country && school.country !== country) return false
    if (!includeQueued && programIdentitiesForSchool(school.id).length === 0) return false
    const existing = previousBySchool.get(school.id)
    if (refresh) return true
    if (reclassifyCached) return Boolean(existing?.evidenceUrl && cacheByUrl.has(canonical(existing.evidenceUrl)))
    if (retryUnresolved) return !existing || existing.status === 'unresolved'
    return !existing
  })

  const hostActive = new Map<string, number>()
  const hostWaiters = new Map<string, Array<() => void>>()
  const acquireHost = async (host: string) => {
    if ((hostActive.get(host) || 0) < perHostConcurrency) { hostActive.set(host, (hostActive.get(host) || 0) + 1); return }
    await new Promise<void>(resolveWait => { const waiters = hostWaiters.get(host) || []; waiters.push(resolveWait); hostWaiters.set(host, waiters) })
    hostActive.set(host, (hostActive.get(host) || 0) + 1)
  }
  const releaseHost = (host: string) => {
    hostActive.set(host, Math.max(0, (hostActive.get(host) || 1) - 1))
    hostWaiters.get(host)?.shift()?.()
  }

  const results: PlatformRecord[] = []
  let cursor = 0
  let fetched = 0
  let cached = 0
  const worker = async () => {
    while (cursor < targets.length) {
      const school = targets[cursor++]
      const identities = programIdentitiesForSchool(school.id)
      const evidenceUrl = identities[0]?.programUrl || school.institutionIdentity?.officialHomepage || school.source.url
      const canonicalUrl = canonical(evidenceUrl)
      const officialHomepage = school.institutionIdentity?.officialHomepage || school.source.url
      const cachedPage = cacheByUrl.get(canonicalUrl)
      let page: { url: string; html: string; path: string; fetchStatus: 'cached' | 'fetched'; accessMethod: 'direct-official-page' | 'read-only-render-of-official-page' }
      try {
        if (registrableDomain(evidenceUrl) !== registrableDomain(officialHomepage)) throw new Error(`Institution-domain mismatch: discovered page ${registrableDomain(evidenceUrl)} is outside the verified current institution domain ${registrableDomain(officialHomepage)}`)
        if (cachedPage && !refresh) {
          page = { url: canonicalUrl, html: cachedPage.html, path: cachedPage.path, fetchStatus: 'cached', accessMethod: cachedPage.html.includes('URL Source:') ? 'read-only-render-of-official-page' : 'direct-official-page' }
          cached += 1
        } else {
          const host = new URL(evidenceUrl).hostname
          await acquireHost(host)
          let response: Awaited<ReturnType<typeof request>>
          try { response = await request(evidenceUrl) } finally { releaseHost(host) }
          const filename = evidenceFilename(evidenceUrl)
          const path = resolve(evidenceDirectory, filename)
          const saved = `${evidenceHeader(evidenceUrl)}${response.html}`
          await writeFile(path, saved, 'utf8')
          cacheByUrl.set(canonicalUrl, { path: `docs/catalog-platform-evidence/pages/${filename}`, html: saved })
          page = { url: response.url, html: saved, path: `docs/catalog-platform-evidence/pages/${filename}`, fetchStatus: 'fetched', accessMethod: response.accessMethod }
          fetched += 1
        }
        const classification = classifyCatalogPlatform(page.url, page.html)
        results.push({ schoolId: school.id, schoolName: school.name, country: school.country, status: classification.status, family: classification.family, confidence: classification.confidence, reusableAdapter: classification.reusableAdapter, evidenceUrl: canonicalUrl, evidencePath: page.path, signals: classification.signals, catalogLinkCandidates: catalogLinkCandidates(page.html, page.url), checkedAt, fetchStatus: page.fetchStatus, accessMethod: page.accessMethod })
      } catch (error) {
        results.push({ schoolId: school.id, schoolName: school.name, country: school.country, status: 'unresolved', family: null, confidence: 0, reusableAdapter: null, evidenceUrl: canonicalUrl, evidencePath: null, signals: [], catalogLinkCandidates: [], checkedAt, fetchStatus: 'failed', failureReason: String(error) })
      }
      process.stdout.write(`[platform ${results.length}/${targets.length}] ${school.name}: ${results.at(-1)?.status}\n`)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, targets.length)) }, () => worker()))

  const records = [...previousBySchool.values().filter(record => !results.some(result => result.schoolId === record.schoolId)), ...results]
    .sort((left, right) => left.country.localeCompare(right.country) || left.schoolName.localeCompare(right.schoolName))
  const byFamily = records.reduce<Record<string, number>>((summary, record) => { const key = record.family || 'unresolved'; summary[key] = (summary[key] || 0) + 1; return summary }, {})
  const summary = { institutions: records.length, adapterReady: records.filter(record => record.status === 'adapter-ready').length, reviewRequired: records.filter(record => record.status === 'review-required').length, unresolved: records.filter(record => record.status === 'unresolved').length, fetchedThisRun: fetched, cacheReusedThisRun: cached, byFamily }
  await writeJsonAtomic(outputPath, { generatedAt: new Date().toISOString(), checkedAt, methodology: 'Cache-first official-page catalog platform identification. Platform signatures only prioritize reusable adapters; they never establish catalog completeness. Catalog completion still requires official enumeration and discovered = verified + explicitly excluded + unresolved with unresolved = 0.', summary, records })
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`)
}

await main()
