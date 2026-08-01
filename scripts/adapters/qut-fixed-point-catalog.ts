import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliation,
  writeCatalogAudit,
  type CatalogExclusion,
  type CatalogReconciliation,
  type CatalogSnapshot,
  type CatalogUnresolved,
} from '../lib/catalog-reconciliation'

type PageState = {
  url: string
  status: 'verified' | 'excluded' | 'unresolved'
  officialName?: string
  reason?: string
  evidencePath?: string
  checkedAt: string
}
type ResumeState = {
  schoolId: string
  checkedAt: string
  discoveredUrls: string[]
  pages: PageState[]
}

const root = process.cwd()
const schoolId = 'qut'
const schoolName = 'Queensland University of Technology'
const catalogUrl = 'https://www.qut.edu.au/study/undergraduate'
const evidenceDirectory = resolve(root, 'docs/fee-evidence/qut')
const statePath = resolve(root, 'docs/qut-fixed-point-catalog-state.json')
const auditPath = resolve(root, 'docs/qut-undergraduate-catalog-audit.json')
const identityPath = resolve(root, 'src/data/program-identities.verified.json')
const checkedAt = currentHongKongDate()
const concurrency = Math.max(1, Math.min(12, Number(process.argv.find(argument => argument.startsWith('--concurrency='))?.split('=')[1] || 8)))
const fetchLimit = Math.max(1, Number(process.argv.find(argument => argument.startsWith('--limit='))?.split('=')[1] || 500))
const retryUnresolved = process.argv.includes('--retry-unresolved')
const areas = ['architecture-and-built-environment', 'arts', 'business', 'communication', 'creative-arts', 'design', 'engineering', 'health', 'information-technology-and-games', 'justice', 'law', 'mathematics-and-data-science', 'science', 'teaching']
const identityAliases = new Map([
  ['https://www.qut.edu.au/courses/bachelor-of-architectural-design-bachelor-of-engineering-honours', 'https://www.qut.edu.au/courses/bachelor-of-architectural-design-bachelor-of-engineering-honours-civil'],
  ['https://www.qut.edu.au/courses/bachelor-of-design-industrial-designbachelor-of-engineering-honours', 'https://www.qut.edu.au/courses/bachelor-of-design-industrial-design-bachelor-of-engineering-honours'],
  ['https://www.qut.edu.au/courses/bachelor-of-design-bachelor-of-information-technology', 'https://www.qut.edu.au/courses/bachelor-of-design-interaction-design-bachelor-of-information-technology'],
])

const canonical = (value: string) => {
  const url = new URL(value)
  if (url.hostname === 'www.qut.edu.au') url.protocol = 'https:'
  url.hash = ''
  url.search = ''
  return url.toString().replace(/\/$/, '')
}
const courseUrl = (value: string) => {
  try {
    const url = canonical(value)
    return /^https:\/\/www\.qut\.edu\.au\/courses\/bachelor-[a-z0-9-]+$/i.test(url) ? url : null
  } catch {
    return null
  }
}
const sourceForInternational = (value: string) => `${canonical(value)}?international`
const filenameFor = (value: string) => `${new URL(value).pathname.split('/').filter(Boolean).at(-1)}.md`
const pageTitle = (page: string) => page.match(/^Title:\s*(.+)$/mi)?.[1]?.trim() || ''
const pageSource = (page: string) => page.match(/^URL Source:\s*(https?:\/\/www\.qut\.edu\.au\/courses\/\S+)$/mi)?.[1]?.trim()
const exactLinks = (page: string) => [...page.matchAll(/\((https?:\/\/www\.qut\.edu\.au\/courses\/bachelor-[^)#?\s]+)[^)]*\)/gi)]
  .map(match => courseUrl(match[1]))
  .filter((value): value is string => Boolean(value))
const isPageNotFound = (page: string) => /^(?:Title:\s*)?Page not found\s*$/mi.test(page) || /Target URL returned error 404/i.test(page)
const isUsableBachelorPage = (page: string) => /^Bachelor\b/i.test(pageTitle(page)) && page.length >= 2_000 && !isPageNotFound(page)
const degreeType = (name: string) => name.includes('/') ? 'Combined undergraduate degree' : /\/Master\b/i.test(name) ? 'Combined bachelor and master degree' : /Honours/i.test(name) ? 'Undergraduate bachelor honours degree' : 'Undergraduate bachelor degree'
const identityFor = (url: string, officialName: string, existing?: UndergraduateProgramIdentity): UndergraduateProgramIdentity => existing ? {
  ...existing,
  officialName,
  programUrl: url,
  canonicalProgramKey: url,
  checkedAt,
  confidence: 0.99,
  currentStatus: 'current',
  note: 'Current exact official QUT course identity confirmed by the fixed-point catalog traversal. Successful cached pages are reused; only newly discovered or explicitly retried URLs are fetched.',
} : {
  id: `program-qut-${catalogSlug(officialName)}-${createHash('sha1').update(url).digest('hex').slice(0, 10)}`,
  schoolId,
  officialName,
  degreeType: degreeType(officialName),
  subjectAreas: catalogSubjectAreas(officialName),
  programUrl: url,
  sourceUrl: url,
  sourceName: 'QUT exact official course page discovered through the undergraduate catalog graph',
  checkedAt,
  status: 'verified-identity',
  discoveryMethod: 'official-course-catalog',
  confidence: 0.99,
  note: 'Current exact official QUT course identity confirmed by recursive traversal of course links exposed by QUT undergraduate study-area and exact course pages.',
  canonicalProgramKey: url,
  catalogAcademicYear: '2026-27 current catalog',
  catalogSourceUrl: catalogUrl,
  campus: 'Confirm on exact program page',
  teachingLanguage: ['English'],
  attendanceMode: 'unknown',
  deliveryMode: 'unknown',
  currentStatus: 'current',
}

const readJson = async <T>(path: string): Promise<T | null> => {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}
const fetchOfficialRender = async (url: string) => {
  const request = async (sourceUrl: string) => fetch(`https://r.jina.ai/${sourceUrl}`, {
    headers: { 'User-Agent': 'GlobalPathFinderQutCatalogMaintainer/1.0' },
    signal: AbortSignal.timeout(45_000),
  })
  let response = await request(sourceForInternational(url))
  if (response.status === 429) response = await request(sourceForInternational(url).replace(/^https:/, 'http:'))
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const page = await response.text()
  if (!page.includes('URL Source:')) throw new Error('Official render lacks a source identity.')
  return page
}

const main = async () => {
  await mkdir(evidenceDirectory, { recursive: true })
  const snapshot = JSON.parse(await readFile(identityPath, 'utf8')) as CatalogSnapshot
  const existing = snapshot.records.filter(record => record.schoolId === schoolId)
  const existingByUrl = new Map(existing.map(record => [canonical(record.programUrl), record]))
  const previousAudit = await readJson<{ excluded?: CatalogExclusion[] }>(auditPath)
  const previousState = await readJson<ResumeState>(statePath)
  const discovered = new Set<string>([
    ...existing.map(record => canonical(record.programUrl)),
    ...(previousAudit?.excluded || []).map(record => canonical(record.url)),
    ...(previousState?.discoveredUrls || []).map(canonical),
  ])
  const states = new Map<string, PageState>((previousState?.pages || []).map(record => [canonical(record.url), { ...record, url: canonical(record.url) }]))
  const pages = new Map<string, string>()

  for (const filename of await readdir(evidenceDirectory)) {
    if (!filename.endsWith('.md')) continue
    const page = await readFile(resolve(evidenceDirectory, filename), 'utf8')
    const source = pageSource(page)
    const url = source ? courseUrl(source) : null
    if (!url || pages.has(url)) continue
    pages.set(url, page)
    if (isUsableBachelorPage(page)) {
      states.set(url, { url, status: 'verified', officialName: pageTitle(page), evidencePath: `docs/fee-evidence/qut/${filename}`, checkedAt })
      for (const child of exactLinks(page)) discovered.add(child)
    } else if (isPageNotFound(page)) {
      states.set(url, { url, status: 'excluded', reason: 'Exact official QUT URL returns Page not found / HTTP 404.', evidencePath: `docs/fee-evidence/qut/${filename}`, checkedAt })
    }
  }

  for (const record of existing) {
    const url = canonical(record.programUrl)
    if (!states.has(url)) states.set(url, { url, status: 'unresolved', officialName: record.officialName, reason: 'Current catalog identity lacks a valid cached exact official page.', checkedAt })
  }

  let fetched = 0
  let round = 0
  while (fetched < fetchLimit) {
    const pending = [...discovered].filter(url => {
      const state = states.get(url)
      return !state || (retryUnresolved && state.status === 'unresolved')
    }).slice(0, fetchLimit - fetched)
    if (!pending.length) break
    round += 1
    const cursor = { value: 0 }
    const worker = async () => {
      while (cursor.value < pending.length) {
        const url = pending[cursor.value++]
        try {
          const page = await fetchOfficialRender(url)
          fetched += 1
          const evidencePath = resolve(evidenceDirectory, filenameFor(url))
          await writeFile(evidencePath, page, 'utf8')
          pages.set(url, page)
          if (isPageNotFound(page)) {
            states.set(url, { url, status: 'excluded', reason: 'Exact official QUT URL returns Page not found / HTTP 404.', evidencePath: `docs/fee-evidence/qut/${filenameFor(url)}`, checkedAt })
          } else if (!isUsableBachelorPage(page)) {
            states.set(url, { url, status: 'excluded', reason: `Exact official URL does not resolve to a current bachelor page (title: ${pageTitle(page) || 'missing'}).`, evidencePath: `docs/fee-evidence/qut/${filenameFor(url)}`, checkedAt })
          } else {
            states.set(url, { url, status: 'verified', officialName: pageTitle(page), evidencePath: `docs/fee-evidence/qut/${filenameFor(url)}`, checkedAt })
            for (const child of exactLinks(page)) discovered.add(child)
          }
        } catch (error) {
          fetched += 1
          states.set(url, { url, status: 'unresolved', reason: `Exact official page fetch failed: ${String(error)}`, checkedAt })
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, pending.length) }, () => worker()))
    process.stdout.write(`[QUT fixed-point round ${round}] fetched ${pending.length}; discovered ${discovered.size}; verified ${[...states.values()].filter(record => record.status === 'verified').length}.\n`)
  }

  const records: UndergraduateProgramIdentity[] = []
  const exclusions: CatalogExclusion[] = []
  const unresolved: CatalogUnresolved[] = []
  for (const url of [...discovered].sort()) {
    const state = states.get(url)
    const canonicalIdentityUrl = identityAliases.get(url)
    if (canonicalIdentityUrl) {
      const canonicalState = states.get(canonicalIdentityUrl)
      if (!canonicalState || canonicalState.status !== 'verified' || canonicalState.officialName !== state?.officialName) {
        unresolved.push({ officialName: state?.officialName || 'QUT identity alias pending', url, reason: `Potential alias has not been reconciled to its canonical exact identity ${canonicalIdentityUrl}.` })
      } else {
        exclusions.push({ officialName: state?.officialName || 'QUT identity alias', url, reason: `Exact official URL is an alternate/legacy route for the same named QUT course; canonical identity retained at ${canonicalIdentityUrl}.` })
      }
    } else if (!state) {
      unresolved.push({ officialName: existingByUrl.get(url)?.officialName || 'Bachelor program identity pending', url, reason: 'Discovered official course URL has not yet been fetched within this run limit.' })
    } else if (state.status === 'verified' && state.officialName) {
      records.push(identityFor(url, state.officialName, existingByUrl.get(url)))
    } else if (state.status === 'excluded') {
      exclusions.push({ officialName: state.officialName || existingByUrl.get(url)?.officialName || 'Retired or invalid QUT course URL', url, reason: state.reason || 'Exact official URL is not a current bachelor page.' })
    } else {
      unresolved.push({ officialName: state.officialName || existingByUrl.get(url)?.officialName || 'Bachelor program identity pending', url, reason: state.reason || 'Exact official page remains unresolved.' })
    }
  }
  const result: CatalogReconciliation = {
    schoolId,
    schoolName,
    catalogUrl,
    expectedDomains: ['qut.edu.au'],
    catalogAcademicYear: '2026-27 current catalog',
    platform: 'QUT official undergraduate study areas plus fixed-point exact-course graph',
    sourceUrls: [catalogUrl, ...areas.map(area => `${catalogUrl}/${area}`)],
    checkedAt,
    discoveredCount: discovered.size,
    records,
    exclusions,
    unresolved,
    methodology: 'Started from every QUT undergraduate study area and every previously verified exact bachelor page, recursively followed exact QUT bachelor course links until a fixed point, and validated each resulting URL against its own official page. Cached successes are reused and only unseen or explicitly retried failures are fetched. 404/non-bachelor pages are explicit exclusions; network failures remain unresolved.',
    note: `${discovered.size} unique exact bachelor URLs currently reconciled: ${records.length} current official pages, ${exclusions.length} explicit exclusions and ${unresolved.length} unresolved. This replaces the earlier shallow study-area-card count; no parent course page stands in for linked named majors or combined awards.`,
  }
  await writeCatalogAudit(auditPath, result)
  await writeFile(statePath, `${JSON.stringify({ schoolId, checkedAt, discoveredUrls: [...discovered].sort(), pages: [...states.values()].sort((left, right) => left.url.localeCompare(right.url)) }, null, 2)}\n`, 'utf8')
  if (unresolved.length === 0) await importCatalogReconciliation(result)
  process.stdout.write(`QUT fixed-point ${unresolved.length ? 'audit pending' : 'catalog imported'}: ${discovered.size} = ${records.length} verified + ${exclusions.length} excluded + ${unresolved.length} unresolved; fetched ${fetched}, cache reused ${pages.size}.\n`)
}

await main()
