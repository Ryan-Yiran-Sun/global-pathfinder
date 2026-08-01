import { mkdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { CatalogReconciliation } from '../lib/catalog-reconciliation'
import { currentHongKongDate, readOfficialOrEvidence } from '../lib/catalog-reconciliation'
import { writeJsonAtomic } from '../lib/atomic-json'

type Page = { name: string; url: string; title: string; body: string }
const catalogPath = resolve(process.cwd(), 'docs/import-staging/italy/catalogs/catalog-italy-1.json')
const outputPath = resolve(process.cwd(), 'docs/requirement-evidence/italy/sapienza/all-apply-pages.official.json')
const pageDirectory = resolve(process.cwd(), 'docs/requirement-evidence/italy/sapienza/apply-pages')
const compact = (value: string) => value.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&#39;|&apos;|&rsquo;/gi, "'").replace(/&quot;/gi, '"').replace(/\s+/g, ' ').trim()
const safe = (value: string) => value.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 180)

const main = async () => {
  const catalog = JSON.parse(await readFile(catalogPath, 'utf8')) as CatalogReconciliation
  const pages = new Map<string, Page>()
  try { const existing = JSON.parse(await readFile(outputPath, 'utf8')) as { records?: Page[] }; for (const page of existing.records || []) pages.set(page.url, page) } catch { /* first run */ }
  const failures: Array<{ name: string; url: string; error: string }> = []
  const refresh = process.argv.includes('--refresh')
  let cursor = 0
  let writeChain = Promise.resolve()
  const persist = () => { const value = { checkedAt: currentHongKongDate(), schoolId: catalog.schoolId, catalogCount: catalog.records.length, records: [...pages.values()].sort((a, b) => a.url.localeCompare(b.url)) }; writeChain = writeChain.then(() => writeJsonAtomic(outputPath, value)); return writeChain }
  await mkdir(dirname(outputPath), { recursive: true })
  await Promise.all(Array.from({ length: 10 }, async () => {
    while (true) {
      const index = cursor++
      if (index >= catalog.records.length) return
      const record = catalog.records[index]
      const url = `${record.programUrl.replace(/\/$/, '')}/apply`
      try {
        const html = await readOfficialOrEvidence(url, resolve(pageDirectory, `${safe(record.id)}.html`), refresh, { minLength: 7_000, timeoutMs: 90_000, maxAttempts: 3 })
        const title = compact(html.match(/<title[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] || '')
        if (!title || /page not found|http 404|access denied/i.test(title)) throw new Error(`page unavailable: ${title || 'missing title'}`)
        pages.set(url, { name: record.officialName, url, title, body: compact(html) })
        await persist()
      } catch (error) { failures.push({ name: record.officialName, url, error: error instanceof Error ? error.message : String(error) }) }
    }
  }))
  await writeChain
  if (failures.length) throw new Error(`Sapienza apply cache incomplete: ${pages.size}/${catalog.records.length}; ${failures.length} failures:\n${failures.map((failure) => `${failure.name}: ${failure.error}`).join('\n')}`)
  process.stdout.write(`Sapienza apply pages: ${pages.size}/${catalog.records.length}.\n`)
}

await main()
