import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importCostReconciliation } from '../lib/cost-reconciliation'

type Snapshot = {
  records: UndergraduateProgramIdentity[]
  catalogs?: Array<{ schoolId: string; status: string; verifiedCount: number }>
}

const schoolId = 'tudelft'
const schoolName = 'Delft University of Technology'
const sourceUrl = 'https://www.tudelft.nl/en/education/study-programme-orientation/practical-matters/tuition-fee-finances'
const evidencePath = resolve(process.cwd(), 'docs/requirement-evidence/tudelft-tuition-fees-finances.html')
const hash = (value: string) => createHash('sha1').update(value).digest('hex').slice(0, 12)

export const parseTuDelftBachelorFees = (html: string) => {
  const normalized = html.replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ')
  const statutory = normalized.match(/2026\/2027[\s\S]{0,500}?Statutory rate[\s\S]{0,300}?€\s*2[.,]694/i)
  const institutional = normalized.match(/2026\/2027[\s\S]{0,900}?Institutional rate[\s\S]{0,500}?BSc\s*€\s*19[.,]906/i)
  const nonEu = normalized.match(/BSc non-EU \(incl UK\)[\s\S]{0,180}?€\s*19[.,]906/i)
  if (!statutory || !institutional || !nonEu) throw new Error('TU Delft: 2026/2027 Bachelor tuition assertions changed; manual review required.')
  return { statutory: 2694, institutional: 19906 }
}

const main = async () => {
  const snapshot = JSON.parse(await readFile(resolve(process.cwd(), 'src/data/program-identities.verified.json'), 'utf8')) as Snapshot
  const identities = snapshot.records.filter((record) => record.schoolId === schoolId)
  const catalog = snapshot.catalogs?.find((record) => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== 17 || identities.length !== 17) {
    throw new Error(`${schoolName}: complete 17-program catalogue required.`)
  }
  const fees = parseTuDelftBachelorFees(await readFile(evidencePath, 'utf8'))
  const checkedAt = currentHongKongDate()
  const records: ProgramCostEvidence[] = identities.map((identity) => ({
    id: `cost-tudelft-${hash(identity.programUrl)}`,
    schoolId,
    officialName: identity.officialName,
    programUrl: identity.programUrl,
    canonicalProgramKey: identity.canonicalProgramKey || identity.programUrl,
    audience: 'international',
    status: 'verified-variable',
    currency: 'EUR',
    min: fees.statutory,
    max: fees.institutional,
    academicYear: '2026-2027',
    period: 'year',
    standardStudyLoad: 'One academic year of a full-time TU Delft Bachelor programme',
    feeBasis: 'TU Delft publishes one 2026/2027 statutory Bachelor rate and one 2026/2027 institutional Bachelor rate. Eligibility depends on nationality, residence status and prior enrolment conditions, not on the programme title.',
    rawStatement: '2026/2027 statutory rate: €2,694. 2026/2027 institutional rate: BSc €19,906. TU Delft also labels BSc non-EU (including UK) tuition as €19,906 in its 2026/2027 payment table.',
    sourceUrl,
    sourceName: 'TU Delft official Tuition Fees & Finances page',
    checkedAt,
    accessMethod: 'direct-official-page',
    confidence: 0.99,
    nextReviewAt: '2027-04-01',
    note: 'Exact rule-based range applied to this exact BSc identity. It is not an institutional average and excludes living costs, visa, housing-service fees, books and other non-tuition expenses.',
  }))
  await importCostReconciliation({
    schoolId,
    records,
    unresolved: [],
    catalogProgramCount: 17,
    excludedCount: 0,
    checkedAt,
    methodology: 'Applied TU Delft’s official 2026/2027 Bachelor statutory/institutional tuition rules to every exact Bachelor identity. The two exact amounts remain conditional on the student’s legal fee category; living and service costs are not folded into tuition.',
    note: '17/17 exact Bachelor tuition slots closed; 0 unresolved.',
  }, resolve(process.cwd(), 'src/data/program-cost-evidence.verified.json'))
  process.stdout.write(`${schoolName}: 17 exact tuition slots complete; 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('tudelft-program-costs.ts')) await main()
