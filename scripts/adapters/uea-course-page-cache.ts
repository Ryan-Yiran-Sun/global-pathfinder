import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { currentHongKongDate, readOfficialOrEvidence } from '../lib/catalog-reconciliation'

type Audit = { status: string; verifiedCount: number; unresolvedCount: number; records: Array<{ officialName: string; programUrl: string }> }
type PageRecord = { officialName: string; programUrl: string; evidencePath: string; title: string; identityConfirmed: boolean }
const auditPath = resolve(process.cwd(), 'docs/uea-undergraduate-catalog-audit.json')
const outputPath = resolve(process.cwd(), 'docs/requirement-evidence/uea/exact-program-page-audit.json')
const pageDirectory = resolve(process.cwd(), 'docs/requirement-evidence/uea/program-pages')
const safe = (value: string) => value.replace(/^https?:\/\//, '').replace(/[^a-zA-Z0-9._-]+/g, '-').slice(-170)
const compact = (value: string) => value.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/gi, '&').replace(/&nbsp;|&#160;/gi, ' ').replace(/\s+/g, ' ').trim()
const title = (html: string) => compact(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '')
const mapConcurrent = async <T, R>(items: T[], concurrency: number, mapper: (item: T) => Promise<R>) => {
  const output = new Array<R>(items.length); let cursor = 0
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) { const index = cursor++; if (index >= items.length) return; output[index] = await mapper(items[index]) }
  }))
  return output
}

const main = async () => {
  const audit = JSON.parse(await readFile(auditPath, 'utf8')) as Audit
  if (audit.status !== 'complete' || audit.verifiedCount !== 374 || audit.unresolvedCount !== 0) throw new Error('UEA complete 374-program audit is required.')
  const refresh = process.argv.includes('--refresh')
  const records = await mapConcurrent(audit.records, 12, async (record): Promise<PageRecord> => {
    const evidencePath = resolve(pageDirectory, `${safe(record.programUrl)}.html`)
    const html = await readOfficialOrEvidence(record.programUrl, evidencePath, refresh, { minLength: 35_000, timeoutMs: 60_000, maxAttempts: 3 })
    const pageTitle = title(html)
    const visible = compact(html)
    const expected = record.officialName.replace(/\s+—\s+[A-Z0-9]+$/, '').replace(/\(Hons\)/gi, '').replace(/[^a-z0-9]+/gi, ' ').trim().toLowerCase().split(' ').filter((term) => term.length > 2)
    const identityConfirmed = !/404|page not found/i.test(pageTitle) && expected.slice(0, 4).filter((term) => visible.toLowerCase().includes(term)).length >= Math.min(2, expected.slice(0, 4).length)
    if (!identityConfirmed) throw new Error(`UEA exact-page identity check failed: ${record.programUrl}`)
    return { ...record, evidencePath: evidencePath.replace(`${process.cwd()}/`, ''), title: pageTitle, identityConfirmed }
  })
  await mkdir(resolve(outputPath, '..'), { recursive: true })
  await writeFile(outputPath, `${JSON.stringify({ checkedAt: currentHongKongDate(), expectedProgramCount: 374, resolvedCount: records.length, unresolvedCount: 0, records }, null, 2)}\n`, 'utf8')
  process.stdout.write(`UEA exact programme pages: ${records.length}/374 confirmed; 0 unresolved.\n`)
}

await main()
