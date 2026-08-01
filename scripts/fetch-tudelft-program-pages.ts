import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../src/types'
import { catalogSlug, readOfficialOrEvidence } from './lib/catalog-reconciliation'

type Snapshot = { records: UndergraduateProgramIdentity[] }
type EvidenceIndexRecord = {
  officialName: string
  programUrl: string
  homepagePath: string
  evidence: Array<{ label: string; url: string; path: string }>
}

const root = process.cwd()
const evidenceDirectory = resolve(root, 'docs/requirement-evidence/tudelft')
const refresh = process.argv.includes('--refresh')
const concurrency = Math.max(1, Math.min(8, Number(process.argv.find((argument) => argument.startsWith('--concurrency='))?.split('=')[1] || 6)))

const decode = (value: string) => value
  .replace(/&amp;/g, '&')
  .replace(/&#39;|&apos;/g, "'")
  .replace(/&nbsp;/g, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()

const relevant = (url: string, label: string) => /admission|application|selection|matching|enrol|tuition|fees|language|portfolio|interview|deadline|requirement/i.test(`${url} ${label}`)

export const parseTuDelftEvidenceLinks = (html: string, programUrl: string) => {
  const rows: Array<{ label: string; url: string }> = []
  for (const match of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const label = decode(match[2])
    let url: URL
    try { url = new URL(match[1], programUrl) } catch { continue }
    if (!/(^|\.)tudelft\.nl$/i.test(url.hostname) || !relevant(url.pathname, label)) continue
    url.hash = ''
    rows.push({ label, url: url.toString().replace(/\/$/, '') })
  }
  return [...new Map(rows.map((row) => [row.url, row])).values()]
}

const mapLimit = async <Input, Output>(items: Input[], limit: number, worker: (item: Input, index: number) => Promise<Output>) => {
  const output = new Array<Output>(items.length)
  let cursor = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++
      output[index] = await worker(items[index], index)
    }
  }))
  return output
}

const main = async () => {
  await mkdir(evidenceDirectory, { recursive: true })
  const snapshot = JSON.parse(await readFile(resolve(root, 'src/data/program-identities.verified.json'), 'utf8')) as Snapshot
  const programmes = snapshot.records.filter((record) => record.schoolId === 'tudelft')
  if (programmes.length !== 17) throw new Error(`TU Delft: expected 17 exact programme identities, found ${programmes.length}.`)

  const index = await mapLimit(programmes, concurrency, async (programme): Promise<EvidenceIndexRecord> => {
    const slug = catalogSlug(programme.officialName)
    const homepagePath = resolve(evidenceDirectory, `${slug}--homepage.html`)
    const homepage = await readOfficialOrEvidence(programme.programUrl, homepagePath, refresh, { minLength: 20_000 })
    if (/<title>404<\/title>/i.test(homepage)) throw new Error(`${programme.officialName}: official programme homepage returned a 404 document.`)
    const links = parseTuDelftEvidenceLinks(homepage, programme.programUrl)
    const evidence = await mapLimit(links, 3, async (link, linkIndex) => {
      const path = resolve(evidenceDirectory, `${slug}--${String(linkIndex + 1).padStart(2, '0')}--${catalogSlug(link.label || new URL(link.url).pathname.split('/').at(-1) || 'evidence')}.html`)
      const html = await readOfficialOrEvidence(link.url, path, refresh, { minLength: 20_000 })
      if (/<title>404<\/title>/i.test(html)) throw new Error(`${programme.officialName}: linked evidence returned a 404 document: ${link.url}`)
      return { ...link, path: path.replace(`${root}/`, '') }
    })
    process.stdout.write(`${programme.officialName}: ${evidence.length} official evidence pages cached.\n`)
    return { officialName: programme.officialName, programUrl: programme.programUrl, homepagePath: homepagePath.replace(`${root}/`, ''), evidence }
  })

  await writeFile(resolve(evidenceDirectory, 'index.json'), `${JSON.stringify({ generatedAt: new Date().toISOString(), records: index }, null, 2)}\n`, 'utf8')
  process.stdout.write(`TU Delft: ${index.length} programme homepages and ${index.reduce((sum, row) => sum + row.evidence.length, 0)} linked evidence pages indexed.\n`)
}

if (process.argv[1]?.endsWith('fetch-tudelft-program-pages.ts')) await main()
