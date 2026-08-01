import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate, readOfficialOrEvidence } from '../lib/catalog-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type PageRecord = { courseId: string; name: string; url: string; title: string; body: string }

const schoolId = 'catalog-united-kingdom-8'
const identityPath = resolve(process.cwd(), 'src/data/program-identities.verified.json')
const outputPath = resolve(process.cwd(), 'docs/requirement-evidence/nottingham/2027-program-pages/all-program-pages.official.json')
const pageDirectory = resolve(process.cwd(), 'docs/requirement-evidence/nottingham/2027-program-pages/pages')
const compact = (value: string) => value.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&pound;/gi, '£').replace(/&#39;|&apos;/gi, "'").replace(/&quot;/gi, '"').replace(/\s+/g, ' ').trim()
const pageTitle = (html: string) => compact(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '')
const safeFileName = (value: string) => value.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 160)

const mapConcurrent = async <T, R>(items: T[], concurrency: number, mapper: (item: T, index: number) => Promise<R>) => {
  const results = new Array<R>(items.length)
  let cursor = 0
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const index = cursor++
      if (index >= items.length) return
      results[index] = await mapper(items[index], index)
    }
  }))
  return results
}

const main = async () => {
  const snapshot = JSON.parse(await readFile(identityPath, 'utf8')) as IdentitySnapshot
  const records = snapshot.records.filter((record) => record.schoolId === schoolId)
  const catalog = snapshot.catalogs?.find((record) => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || records.length !== 201) throw new Error('Nottingham complete 201-program catalogue is required first.')
  const refresh = process.argv.includes('--refresh')
  const pages = await mapConcurrent(records, 10, async (record): Promise<PageRecord> => {
    const path = resolve(pageDirectory, `${safeFileName(record.canonicalProgramKey || record.id)}.html`)
    const html = await readOfficialOrEvidence(record.programUrl, path, refresh, { minLength: 20_000, timeoutMs: 60_000, maxAttempts: 3 })
    const title = pageTitle(html)
    if (!title || /Page Not Found|404/i.test(title)) throw new Error(`Nottingham exact page unavailable: ${record.programUrl}`)
    return { courseId: record.id.replace(/^program-nottingham-/, '').toUpperCase(), name: record.officialName, url: record.programUrl, title, body: compact(html) }
  })
  await mkdir(dirname(outputPath), { recursive: true })
  await writeFile(outputPath, `${JSON.stringify({ checkedAt: currentHongKongDate(), catalogCount: records.length, records: pages }, null, 2)}\n`, 'utf8')
  process.stdout.write(`Nottingham exact page cache: ${pages.length}/201 current pages.\n`)
}

await main()
