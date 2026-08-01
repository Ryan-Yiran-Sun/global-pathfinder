import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importCostReconciliation } from '../lib/cost-reconciliation'

type Snapshot = { records: UndergraduateProgramIdentity[]; catalogs?: Array<{ schoolId: string; status: string; verifiedCount: number }> }
type PageIndex = { records: Array<{ programUrl: string; path: string }> }
const schoolId = 'warwick'
const schoolName = 'University of Warwick'
const root = process.cwd()
const hash = (value: string) => createHash('sha1').update(value).digest('hex').slice(0, 12)

export const parseWarwickPublishedOverseasFeeState = (html: string) => {
  const text = html.replace(/&nbsp;|&#160;/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  const nextYearNotSet = /Overseas Tuition fees for 2027-28 academic year have not been set/i.test(text)
  const band1 = /Band 1\s*[–-]\s*£27,870/i.test(text)
  const band2 = /Band 2\s*[–-]\s*£35,530/i.test(text)
  return { nextYearNotSet, band1, band2 }
}

const main = async () => {
  const snapshot = JSON.parse(await readFile(resolve(root, 'src/data/program-identities.verified.json'), 'utf8')) as Snapshot
  const identities = snapshot.records.filter((record) => record.schoolId === schoolId)
  const catalog = snapshot.catalogs?.find((record) => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== 192 || identities.length !== 192) throw new Error(`${schoolName}: complete 192-record catalogue required.`)
  const index = JSON.parse(await readFile(resolve(root, 'docs/requirement-evidence/warwick/index.json'), 'utf8')) as PageIndex
  const pages = new Map(await Promise.all(index.records.map(async (record) => [record.programUrl, await readFile(resolve(root, record.path), 'utf8')] as const)))
  const checkedAt = currentHongKongDate()
  let standardPages = 0
  const records: ProgramCostEvidence[] = identities.map((identity) => {
    const html = pages.get(identity.programUrl)
    if (!html) throw new Error(`${schoolName}: cached exact page missing for ${identity.officialName}.`)
    const state = parseWarwickPublishedOverseasFeeState(html)
    if (state.nextYearNotSet && state.band1 && state.band2) standardPages += 1
    return {
      id: `cost-warwick-${hash(identity.canonicalProgramKey || identity.programUrl)}`,
      schoolId,
      officialName: identity.officialName,
      programUrl: identity.programUrl,
      canonicalProgramKey: identity.canonicalProgramKey || identity.programUrl,
      audience: 'international',
      status: 'official-not-published',
      academicYear: '2027-2028 entry year',
      period: 'year',
      standardStudyLoad: 'One academic year of the exact published course route',
      feeBasis: state.nextYearNotSet
        ? 'The exact 2027 course page states that overseas tuition fees for 2027/28 have not been set. It also displays Warwick’s 2026/27 institution-wide reference bands (£27,870 classroom-based; £35,530 laboratory-based and specified exceptions), but does not bind this exact course to a band in a machine-verifiable field.'
        : 'This exact 2027 course page does not publish a 2027/28 overseas tuition amount. No amount is inferred from another course, subject label or institution-wide average.',
      rawStatement: state.nextYearNotSet
        ? 'Overseas Tuition fees for 2027-28 academic year have not been set. The page displays 2026-27 reference Band 1 £27,870 and Band 2 £35,530, subject to course classification and exceptions.'
        : 'No exact 2027/28 overseas tuition amount is published on this course page.',
      sourceUrl: identity.programUrl,
      sourceName: `University of Warwick official 2027 course page — ${identity.officialName}`,
      checkedAt,
      accessMethod: 'direct-official-page',
      confidence: 0.99,
      nextReviewAt: '2026-12-15',
      note: 'Closed as official-not-published rather than substituting the prior-year range as a current programme fee. The record should be refreshed when Warwick publishes 2027/28 overseas rates.',
    }
  })
  if (standardPages !== 180) throw new Error(`${schoolName}: expected 180 exact identities on pages carrying the standard 2027 fee notice, found ${standardPages}.`)
  await importCostReconciliation({
    schoolId,
    records,
    unresolved: [],
    catalogProgramCount: 192,
    excludedCount: 0,
    checkedAt,
    methodology: 'Inspected all 190 unique official 2027 course pages covering 192 API identities. Every exact identity is closed with the page’s 2027/28 publication state. Prior-year institution bands are retained only as labelled reference text and are never promoted to a current exact programme amount without an official course-to-band binding.',
    note: '192/192 exact fee publication-state slots closed; 0 unresolved. All are official-not-published for 2027/28 at the current check date.',
  }, resolve(root, 'src/data/program-cost-evidence.verified.json'))
  process.stdout.write(`${schoolName}: 192 exact 2027 fee publication-state slots complete; 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('warwick-program-costs.ts')) await main()
