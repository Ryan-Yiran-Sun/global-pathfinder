import { mkdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../../src/types'
import { writeJsonAtomic } from '../lib/atomic-json'
import { currentHongKongDate, readOfficialOrEvidence } from '../lib/catalog-reconciliation'

type Snapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type CachedPage = { name: string; url: string; title: string; body: string }

const schoolId = 'catalog-ireland-4'
const identityPath = resolve(process.cwd(), 'src/data/program-identities.verified.json')
const outputPath = resolve(process.cwd(), 'docs/requirement-evidence/maynooth/program-pages/all-program-pages.official.json')
const pageDirectory = resolve(process.cwd(), 'docs/requirement-evidence/maynooth/program-pages/pages')
const compact = (value: string) => value.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&#39;|&apos;|&rsquo;/gi, "'").replace(/&quot;/gi, '"').replace(/\s+/g, ' ').trim()
const title = (html: string) => compact(html.match(/<title[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] || '')
const safe = (value: string) => value.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 160)

const main = async () => {
  const snapshot = JSON.parse(await readFile(identityPath, 'utf8')) as Snapshot
  const records = snapshot.records.filter((record) => record.schoolId === schoolId)
  const catalog = snapshot.catalogs?.find((record) => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || records.length !== 80) throw new Error('Maynooth complete 80-route catalogue required.')

  const pages = new Map<string, CachedPage>()
  const failures: Array<{ name: string; url: string; error: string }> = []
  const refresh = process.argv.includes('--refresh')
  let cursor = 0
  let writeChain = Promise.resolve()
  const persist = () => {
    const value = { checkedAt: currentHongKongDate(), catalogCount: records.length, records: [...pages.values()].sort((left, right) => left.url.localeCompare(right.url)) }
    writeChain = writeChain.then(() => writeJsonAtomic(outputPath, value))
    return writeChain
  }

  await mkdir(dirname(outputPath), { recursive: true })
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (true) {
      const index = cursor++
      if (index >= records.length) return
      const record = records[index]
      try {
        const html = await readOfficialOrEvidence(record.programUrl, resolve(pageDirectory, `${safe(record.id)}.html`), refresh, { minLength: 25_000, timeoutMs: 90_000, maxAttempts: 3 })
        const pageTitle = title(html)
        if (!pageTitle || /page not found|not found \||http 404/i.test(pageTitle)) throw new Error(`page unavailable: ${pageTitle || 'missing title'}`)
        pages.set(record.programUrl, { name: record.officialName, url: record.programUrl, title: pageTitle, body: compact(html) })
        await persist()
      } catch (error) {
        failures.push({ name: record.officialName, url: record.programUrl, error: error instanceof Error ? error.message : String(error) })
      }
    }
  }))
  await writeChain
  if (failures.length) throw new Error(`Maynooth exact page cache incomplete: ${pages.size}/80; ${failures.length} failures:\n${failures.map((failure) => `${failure.name}: ${failure.error}`).join('\n')}`)
  process.stdout.write(`Maynooth exact page cache: ${pages.size}/80 official qualification pages.\n`)
}

await main()
