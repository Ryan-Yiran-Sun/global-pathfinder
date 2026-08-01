import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate, readOfficialOrEvidence } from '../lib/catalog-reconciliation'

type Snapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
const schoolId = 'catalog-united-kingdom-20'
const identityPath = resolve(process.cwd(), 'src/data/program-identities.verified.json')
const outputPath = resolve(process.cwd(), 'docs/requirement-evidence/st-andrews/program-pages/all-program-pages.official.json')
const pageDirectory = resolve(process.cwd(), 'docs/requirement-evidence/st-andrews/program-pages/pages')
const compact = (value: string) => value.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&pound;/gi, '£').replace(/&#39;|&apos;|&rsquo;/gi, "'").replace(/&quot;/gi, '"').replace(/\s+/g, ' ').trim()
const title = (html: string) => compact(html.match(/<title[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] || '')
const safeName = (value: string) => value.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 160)
const parallel = async <T, R>(items: T[], concurrency: number, fn: (item: T) => Promise<R>) => { const output = new Array<R>(items.length); let cursor = 0; await Promise.all(Array.from({ length: concurrency }, async () => { while (true) { const index = cursor++; if (index >= items.length) return; output[index] = await fn(items[index]) } })); return output }

const main = async () => {
  const snapshot = JSON.parse(await readFile(identityPath, 'utf8')) as Snapshot
  const records = snapshot.records.filter((record) => record.schoolId === schoolId)
  const catalog = snapshot.catalogs?.find((record) => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || records.length !== 152) throw new Error('St Andrews complete 152-program catalogue is required first.')
  const pages = await parallel(records, 10, async (record) => {
    const path = resolve(pageDirectory, `${safeName(record.id)}.html`)
    const html = await readOfficialOrEvidence(record.programUrl, path, process.argv.includes('--refresh'), { minLength: 10_000, timeoutMs: 60_000, maxAttempts: 3 })
    const pageTitle = title(html)
    if (!pageTitle || /Page not found|404/i.test(pageTitle)) throw new Error(`St Andrews exact page unavailable: ${record.programUrl}`)
    return { name: record.officialName, url: record.programUrl, title: pageTitle, body: compact(html) }
  })
  await mkdir(dirname(outputPath), { recursive: true })
  await writeFile(outputPath, `${JSON.stringify({ checkedAt: currentHongKongDate(), catalogCount: records.length, records: pages }, null, 2)}\n`, 'utf8')
  process.stdout.write(`St Andrews exact page cache: ${pages.length}/152 current pages.\n`)
}

await main()
