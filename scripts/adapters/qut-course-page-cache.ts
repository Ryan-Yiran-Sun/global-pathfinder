import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type CacheAudit = {
  schoolId: string
  checkedAt: string
  discoveredCatalogRows: number
  expectedCurrentProgramCount: number
  validCachedCount: number
  failedCount: number
  failures: Array<{ officialName: string; programUrl: string; reason: string }>
}

const schoolId = 'qut'
const root = process.cwd()
const cacheDirectory = resolve(root, 'docs/fee-evidence/qut')
const auditPath = resolve(root, 'docs/requirement-evidence/qut/course-page-cache-audit.json')
const canonical = (value: string) => {
  const url = new URL(value)
  if (url.hostname === 'www.qut.edu.au') url.protocol = 'https:'
  url.hash = ''
  url.search = ''
  return url.toString().replace(/\/$/, '')
}
const slug = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100)
const pageUrl = (page: string) => page.match(/^URL Source:\s*(https?:\/\/www\.qut\.edu\.au\/courses\/\S+)$/mi)?.[1]
const pageTitle = (page: string) => page.match(/^Title:\s*(.+)$/mi)?.[1]?.trim() || ''
const validPage = (page: string, identity: UndergraduateProgramIdentity) => {
  const source = pageUrl(page)
  const title = pageTitle(page)
  if (!source || canonical(source) !== canonical(identity.programUrl)) return false
  if (/page not found|target url returned error|match\.adsrvr\.org/i.test(`${title} ${page.slice(0, 1200)}`)) return false
  if (!/\bbachelor\b/i.test(title) || page.length < 4_000) return false
  return /\b(?:requirements|entry requirements|assumed knowledge|course code|cricos code|highlights|why choose this course|careers and outcomes|details and units|choose one of|major)\b/i.test(page)
}
const fetchOfficialRender = async (programUrl: string) => {
  const sourceUrl = `${canonical(programUrl)}?international`
  const response = await fetch(`https://r.jina.ai/${sourceUrl}`, { headers: { 'User-Agent': 'GlobalPathFinderProgramFieldMaintainer/1.0' }, signal: AbortSignal.timeout(45_000) })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const page = await response.text()
  if (!/^URL Source:/mi.test(page)) throw new Error('Read-only official render did not return a source URL.')
  return page
}

const main = async () => {
  const retryInvalid = process.argv.includes('--retry-invalid')
  const limit = Math.max(1, Number([...process.argv].reverse().find(argument => argument.startsWith('--limit='))?.slice('--limit='.length) || 20))
  const snapshot = JSON.parse(await readFile(resolve(root, 'src/data/program-identities.verified.json'), 'utf8')) as IdentitySnapshot
  const identities = snapshot.records.filter(record => record.schoolId === schoolId)
  const catalog = snapshot.catalogs?.find(record => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== identities.length || catalog.discoveredCount !== catalog.verifiedCount + catalog.excludedCount) throw new Error('QUT complete fixed-point catalog ledger is required before caching application pages.')
  await mkdir(cacheDirectory, { recursive: true })
  const cached = new Map<string, { filename: string; page: string }>()
  for (const filename of await readdir(cacheDirectory)) {
    if (!filename.endsWith('.md')) continue
    const page = await readFile(resolve(cacheDirectory, filename), 'utf8')
    const source = pageUrl(page)
    if (source) cached.set(canonical(source).toLowerCase(), { filename, page })
  }
  const pending = identities.filter(identity => {
    const existing = cached.get(canonical(identity.programUrl).toLowerCase())
    return !existing || (retryInvalid && !validPage(existing.page, identity))
  }).slice(0, limit)
  const failures = new Map<string, string>()
  const cursor = { value: 0 }
  let fetched = 0
  const worker = async () => {
    while (cursor.value < pending.length) {
      const identity = pending[cursor.value++]
      try {
        const page = await fetchOfficialRender(identity.programUrl)
        await writeFile(resolve(cacheDirectory, `${slug(identity.officialName)}.md`), page, 'utf8')
        cached.set(canonical(identity.programUrl).toLowerCase(), { filename: `${slug(identity.officialName)}.md`, page })
        if (!validPage(page, identity)) throw new Error(`Official render failed identity/content validation; title was "${pageTitle(page)}".`)
        fetched += 1
        process.stdout.write(`[QUT cache ${fetched}/${pending.length}] ${identity.officialName}\n`)
      } catch (error) {
        failures.set(canonical(identity.programUrl).toLowerCase(), String(error))
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, () => worker()))
  const invalid = identities.filter(identity => !validPage(cached.get(canonical(identity.programUrl).toLowerCase())?.page || '', identity))
  const audit: CacheAudit = {
    schoolId,
    checkedAt: currentHongKongDate(),
    discoveredCatalogRows: catalog.discoveredCount,
    expectedCurrentProgramCount: identities.length,
    validCachedCount: identities.length - invalid.length,
    failedCount: invalid.length,
    failures: invalid.map(identity => ({ officialName: identity.officialName, programUrl: canonical(identity.programUrl), reason: failures.get(canonical(identity.programUrl).toLowerCase()) || 'No valid exact official course-page render is cached.' })),
  }
  await mkdir(resolve(root, 'docs/requirement-evidence/qut'), { recursive: true })
  await writeFile(auditPath, `${JSON.stringify(audit, null, 2)}\n`, 'utf8')
  process.stdout.write(`QUT course-page cache: ${audit.validCachedCount}/${audit.expectedCurrentProgramCount} current pages valid; ${catalog.excludedCount} catalog exclusion; fetched ${fetched}; invalid ${audit.failedCount}.\n`)
}

await main()
