import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

type DatedRecord = { checkedAt?: string }
type Snapshot = { records: DatedRecord[]; coverage?: Array<{ status?: string }>; catalogs?: Array<{ status?: string }> }

const root = process.cwd()
const definitions = [
  ['program', 'program-identities.verified.json', 30],
  ['fee', 'program-cost-evidence.verified.json', 30],
  ['requirements', 'program-requirement-evidence.verified.json', 30],
  ['ranking', 'institution-rankings.verified.json', 120],
] as const
const now = new Date()
const kinds = Object.fromEntries(await Promise.all(definitions.map(async ([kind, file, thresholdDays]) => {
  const snapshot = JSON.parse(await readFile(resolve(root, 'src/data', file), 'utf8')) as Snapshot
  const dated = snapshot.records.map(record => record.checkedAt).filter((value): value is string => Boolean(value))
  const reviewDue = dated.filter(value => {
    const checked = new Date(value)
    return Number.isNaN(checked.getTime()) || now.getTime() - checked.getTime() > thresholdDays * 86_400_000
  }).length
  return [kind, {
    records: snapshot.records.length,
    completeCoverage: (kind === 'program' ? snapshot.catalogs : snapshot.coverage)?.filter(record => record.status === 'complete').length,
    coverageUnit: kind === 'ranking' ? 'publisher-series' : 'institutions',
    latestCheckedAt: dated.sort().at(-1),
    earliestCheckedAt: dated.sort().at(0),
    reviewDue,
    thresholdDays,
  }]
})))

await writeFile(resolve(root, 'src/data/data-freshness-manifest.json'), `${JSON.stringify({ generatedAt: now.toISOString(), kinds }, null, 2)}\n`)
process.stdout.write('Generated data freshness manifest.\n')
