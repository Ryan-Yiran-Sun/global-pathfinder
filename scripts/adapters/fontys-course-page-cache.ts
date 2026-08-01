import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { writeJsonAtomic } from '../lib/atomic-json'
import { currentHongKongDate, readOfficialOrEvidence } from '../lib/catalog-reconciliation'
import { parseFontysDirectory } from './fontys-undergraduate-catalog'

const directoryPath = resolve(process.cwd(), 'docs/catalog-evidence/fontys/all-programmes.official.html')
const pageDirectory = resolve(process.cwd(), 'docs/requirement-evidence/fontys/program-pages/pages')
const outputPath = resolve(process.cwd(), 'docs/requirement-evidence/fontys/program-pages/all-program-pages.official.json')
const compact = (value: string) => value.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/\s+/g, ' ').trim()
const safe = (value: string) => value.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 150)

const main = async () => {
  const result = parseFontysDirectory(await readFile(directoryPath, 'utf8'))
  const pages = new Map<string, { name: string; url: string; title: string; body: string }>()
  const failures: Array<{ name: string; url: string; error: string }> = []
  const refresh = process.argv.includes('--refresh')
  let cursor = 0
  let writeChain = Promise.resolve()
  const persist = () => { writeChain = writeChain.then(() => writeJsonAtomic(outputPath, { checkedAt: currentHongKongDate(), catalogCount: result.records.length, records: [...pages.values()].sort((a, b) => a.url.localeCompare(b.url)) })); return writeChain }
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (true) {
      const index = cursor++
      if (index >= result.records.length) return
      const record = result.records[index]
      try {
        const html = await readOfficialOrEvidence(record.programUrl, resolve(pageDirectory, `${safe(record.id)}.html`), refresh, { minLength: 15_000, timeoutMs: 90_000, maxAttempts: 3 })
        const pageTitle = compact(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '')
        if (!pageTitle || /page not found|404/i.test(pageTitle)) throw new Error(`page unavailable: ${pageTitle || 'missing title'}`)
        pages.set(record.programUrl, { name: record.officialName, url: record.programUrl, title: pageTitle, body: compact(html) })
        await persist()
      } catch (error) { failures.push({ name: record.officialName, url: record.programUrl, error: error instanceof Error ? error.message : String(error) }) }
    }
  }))
  await writeChain
  if (failures.length) throw new Error(`Fontys page cache incomplete: ${pages.size}/${result.records.length}; ${failures.length} failures:\n${failures.map(item => `${item.name}: ${item.error}`).join('\n')}`)
  process.stdout.write(`Fontys exact page cache: ${pages.size}/${result.records.length}.\n`)
}

await main()
