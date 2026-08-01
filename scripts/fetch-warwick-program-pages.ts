import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../src/types'
import { catalogSlug, readOfficialOrEvidence } from './lib/catalog-reconciliation'

type Snapshot = { records: UndergraduateProgramIdentity[] }
const root = process.cwd()
const directory = resolve(root, 'docs/requirement-evidence/warwick')
const refresh = process.argv.includes('--refresh')
const concurrency = Math.max(1, Math.min(10, Number(process.argv.find((argument) => argument.startsWith('--concurrency='))?.split('=')[1] || 8)))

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
  await mkdir(directory, { recursive: true })
  const snapshot = JSON.parse(await readFile(resolve(root, 'src/data/program-identities.verified.json'), 'utf8')) as Snapshot
  const identities = snapshot.records.filter((record) => record.schoolId === 'warwick')
  if (identities.length !== 192) throw new Error(`Warwick: expected 192 exact API identities, found ${identities.length}.`)
  const uniquePages = [...new Map(identities.map((identity) => [identity.programUrl, identity])).values()]
  if (uniquePages.length !== 190) throw new Error(`Warwick: expected 190 unique public course pages, found ${uniquePages.length}.`)
  let finished = 0
  const records = await mapLimit(uniquePages, concurrency, async (identity) => {
    const path = resolve(directory, `${catalogSlug(new URL(identity.programUrl).pathname)}.html`)
    const html = await readOfficialOrEvidence(identity.programUrl, path, refresh, { minLength: 20_000, timeoutMs: 60_000 })
    if (/<title>404<\/title>/i.test(html)) throw new Error(`${identity.officialName}: official page returned a 404 document.`)
    finished += 1
    if (finished % 20 === 0 || finished === uniquePages.length) process.stdout.write(`Warwick: cached ${finished}/${uniquePages.length} unique course pages.\n`)
    return { programUrl: identity.programUrl, path: path.replace(`${root}/`, ''), bytes: html.length }
  })
  await writeFile(resolve(directory, 'index.json'), `${JSON.stringify({ generatedAt: new Date().toISOString(), identities: identities.length, uniquePages: uniquePages.length, records }, null, 2)}\n`, 'utf8')
}

if (process.argv[1]?.endsWith('fetch-warwick-program-pages.ts')) await main()
