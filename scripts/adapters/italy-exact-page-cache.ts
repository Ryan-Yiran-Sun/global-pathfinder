import { mkdir, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { writeJsonAtomic } from '../lib/atomic-json'
import { currentHongKongDate, readOfficialOrEvidence, type CatalogReconciliation } from '../lib/catalog-reconciliation'

type Page = { name: string; url: string; title: string; body: string }
const stageDirectory = resolve(process.cwd(), 'docs/import-staging/italy/catalogs')
const compact = (value: string) => value.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&#39;|&apos;|&rsquo;/gi, "'").replace(/&quot;/gi, '"').replace(/\s+/g, ' ').trim()
const safe = (value: string) => `${value.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 130)}-${createHash('sha1').update(value).digest('hex').slice(0, 12)}`

const selectedIds = new Set(process.argv.filter((argument) => argument.startsWith('--school=')).map((argument) => argument.slice('--school='.length)))
const configs = [
  { schoolId: 'catalog-italy-0', slug: 'polimi', minLength: 100_000 },
  { schoolId: 'catalog-italy-3', slug: 'polito', minLength: 50_000 },
  { schoolId: 'catalog-italy-1', slug: 'sapienza', minLength: 8_000 },
  { schoolId: 'catalog-italy-5', slug: 'luiss', minLength: 15_000 },
].filter((config) => !selectedIds.size || selectedIds.has(config.schoolId))

const main = async () => {
  const refresh = process.argv.includes('--refresh')
  await Promise.all(configs.map(async (config) => {
    const catalog = JSON.parse(await readFile(resolve(stageDirectory, `${config.schoolId}.json`), 'utf8')) as CatalogReconciliation
    const outputPath = resolve(process.cwd(), `docs/requirement-evidence/italy/${config.slug}/all-program-pages.official.json`)
    const pageDirectory = resolve(process.cwd(), `docs/requirement-evidence/italy/${config.slug}/pages`)
    const pages = new Map<string, Page>()
    try {
      const existing = JSON.parse(await readFile(outputPath, 'utf8')) as { records?: Page[] }
      for (const page of existing.records || []) pages.set(page.url, page)
    } catch { /* first run */ }
    const failures: Array<{ name: string; url: string; error: string }> = []
    let cursor = 0
    let writeChain = Promise.resolve()
    const persist = () => {
      const value = { checkedAt: currentHongKongDate(), schoolId: config.schoolId, catalogCount: catalog.records.length, records: [...pages.values()].sort((left, right) => left.url.localeCompare(right.url)) }
      writeChain = writeChain.then(() => writeJsonAtomic(outputPath, value))
      return writeChain
    }
    await mkdir(dirname(outputPath), { recursive: true })
    await Promise.all(Array.from({ length: config.schoolId === 'catalog-italy-1' ? 10 : 12 }, async () => {
      while (true) {
        const index = cursor++
        if (index >= catalog.records.length) return
        const record = catalog.records[index] as UndergraduateProgramIdentity
        try {
          const html = await readOfficialOrEvidence(record.programUrl, resolve(pageDirectory, `${safe(record.id)}.html`), refresh, { minLength: config.minLength, timeoutMs: 90_000, maxAttempts: 3 })
          const title = compact(html.match(/<title[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] || '')
          if (!title || /page not found|not found \||http 404|access denied/i.test(title)) throw new Error(`page unavailable: ${title || 'missing title'}`)
          pages.set(record.programUrl, { name: record.officialName, url: record.programUrl, title, body: compact(html) })
          await persist()
        } catch (error) { failures.push({ name: record.officialName, url: record.programUrl, error: error instanceof Error ? error.message : String(error) }) }
      }
    }))
    await writeChain
    if (failures.length) throw new Error(`${config.slug} exact-page cache incomplete: ${pages.size}/${catalog.records.length}; ${failures.length} failures:\n${failures.map((failure) => `${failure.name}: ${failure.error}`).join('\n')}`)
    process.stdout.write(`${config.slug}: ${pages.size}/${catalog.records.length} exact official programme pages cached.\n`)
  }))
}

await main()
