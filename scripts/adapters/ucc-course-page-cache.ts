import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate, readOfficialOrEvidence } from '../lib/catalog-reconciliation'

type Snapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
const schoolId = 'catalog-ireland-2'
const identityPath = resolve(process.cwd(), 'src/data/program-identities.verified.json')
const outputPath = resolve(process.cwd(), 'docs/requirement-evidence/ucc/program-pages/all-program-pages.official.json')
const pageDirectory = resolve(process.cwd(), 'docs/requirement-evidence/ucc/program-pages/pages')
const compact = (value: string) => value.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&euro;/gi, '€').replace(/&#39;|&apos;|&rsquo;/gi, "'").replace(/&quot;/gi, '"').replace(/\s+/g, ' ').trim()
const title = (html: string) => compact(html.match(/<title[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] || '')
const safeName = (value: string) => value.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 160)
const parallel = async <T, R>(items: T[], concurrency: number, fn: (item: T) => Promise<R>) => { const output = new Array<R>(items.length); let cursor = 0; await Promise.all(Array.from({ length: concurrency }, async () => { while (true) { const index = cursor++; if (index >= items.length) return; output[index] = await fn(items[index]) } })); return output }

const main = async () => {
  const snapshot = JSON.parse(await readFile(identityPath, 'utf8')) as Snapshot
  const records = snapshot.records.filter((record) => record.schoolId === schoolId)
  const catalog = snapshot.catalogs?.find((record) => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || records.length !== 119) throw new Error('UCC complete 119-program/pathway catalogue is required first.')
  const pages = await parallel(records, 10, async (record) => {
    const html = await readOfficialOrEvidence(record.programUrl, resolve(pageDirectory, `${safeName(record.id)}.html`), process.argv.includes('--refresh'), { minLength: 8_000, timeoutMs: 60_000, maxAttempts: 3 })
    const pageTitle = title(html)
    if (!pageTitle || /Page not found|404 error/i.test(pageTitle)) throw new Error(`UCC exact page unavailable: ${record.programUrl}`)
    return { name: record.officialName, url: record.programUrl, title: pageTitle, body: compact(html) }
  })
  await mkdir(dirname(outputPath), { recursive: true })
  await writeFile(outputPath, `${JSON.stringify({ checkedAt: currentHongKongDate(), catalogCount: records.length, records: pages }, null, 2)}\n`, 'utf8')
  process.stdout.write(`UCC exact page cache: ${pages.length}/119 current pages.\n`)
}

await main()
