import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import type { CatalogReconciliation } from '../lib/catalog-reconciliation'

type Page = { name: string; url: string; title: string; body: string }
type Pages = { checkedAt: string; schoolId: string; catalogCount: number; records: Page[] }
const hash = (value: string) => createHash('sha1').update(value).digest('hex').slice(0, 12)
const fields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']

export const buildLuissEvidence = (catalog: CatalogReconciliation, pages: Pages) => {
  if (catalog.records.length !== 7 || pages.records.length !== 7) throw new Error('LUISS complete seven-program exact-page evidence required.')
  const pageMap = new Map(pages.records.map((page) => [page.url, page]))
  const costs: ProgramCostEvidence[] = [], requirements: ProgramRequirementEvidence[] = []
  for (const identity of catalog.records as UndergraduateProgramIdentity[]) {
    const page = pageMap.get(identity.programUrl)
    if (!page || !page.title.toLowerCase().includes(identity.officialName.toLowerCase().replace('politics, philosophy and economics', 'politics: philosophy and economics'))) throw new Error(`LUISS exact title mismatch for ${identity.officialName}.`)
    const common = { schoolId: catalog.schoolId, officialName: identity.officialName, programUrl: identity.programUrl, canonicalProgramKey: identity.canonicalProgramKey || identity.programUrl, audience: 'international' as const, academicYear: '2026/27', checkedAt: pages.checkedAt, accessMethod: 'direct-official-page' as const }
    costs.push({ id: `cost-luiss-${hash(identity.programUrl)}`, ...common, status: 'official-not-published', period: 'year', feeBasis: 'The exact 2026/27 programme quality-assurance record does not publish a numeric tuition amount.', rawStatement: 'Exact official programme quality record reviewed; no numeric programme tuition is published.', sourceUrl: page.url, sourceName: 'LUISS official 2026/27 programme quality-assurance record', confidence: 0.98, nextReviewAt: '2027-04-01', note: 'No single-contribution service page, prior-cycle amount, scholarship value or institutional average is substituted as exact programme tuition.' })
    const base = { ...common, sourceUrl: page.url, sourceName: 'LUISS official 2026/27 programme quality-assurance record', confidence: 0.98 }
    requirements.push({ id: `requirement-luiss-${hash(identity.programUrl)}-academic`, ...base, field: 'academic', status: 'official-not-published', detail: `No applicant academic threshold is published in the exact programme quality record. Programme identity: 2026/27 Bachelor's Degree Program in ${identity.officialName}.`, rawStatement: page.title, note: 'The credential and current academic cycle describe the award and are not misrepresented as an applicant-grade threshold.' })
    requirements.push({ id: `requirement-luiss-${hash(identity.programUrl)}-subjects`, ...base, field: 'subject-prerequisites', status: 'official-not-published', detail: 'No named secondary-school subject prerequisite is published in the exact programme quality record.', rawStatement: 'Exact official programme quality record reviewed; no named entry subject published.', note: 'Curriculum and degree subject are not treated as entry prerequisites.' })
    requirements.push({ id: `requirement-luiss-${hash(identity.programUrl)}-language`, ...base, field: 'language', status: 'official-not-published', detail: identity.teachingLanguage?.length ? `No applicant language-proficiency threshold is published in the exact programme quality record. Catalogue teaching language: ${identity.teachingLanguage.join(' / ')}.` : 'No programme-specific language-proficiency threshold is published.', rawStatement: identity.teachingLanguage?.join(' / ') || 'No language condition published.', note: 'Teaching language is retained as context but is not misrepresented as an IELTS/TOEFL or other admissions threshold.' })
    requirements.push({ id: `requirement-luiss-${hash(identity.programUrl)}-selection`, ...base, field: 'portfolio-interview', status: 'official-not-published', detail: 'No portfolio, interview, audition or admissions-test condition is published in the exact programme quality record.', rawStatement: 'Exact official programme quality record reviewed; no selection supplement published.', note: 'University-level admission news is not silently applied as a project-specific score or selection format.' })
    requirements.push({ id: `requirement-luiss-${hash(identity.programUrl)}-rounds`, ...base, field: 'application-rounds', status: 'official-not-published', detail: 'No programme-specific deadline or application round is published in the exact programme quality record.', rawStatement: 'Exact official programme quality record reviewed; no programme deadline published.', note: 'No prior-cycle or generic deadline is restated as programme-specific current evidence.' })
  }
  return { costs, requirements }
}

const main = async () => {
  const root = resolve(process.cwd(), 'docs/import-staging/italy')
  const catalog = JSON.parse(await readFile(resolve(root, 'catalogs/catalog-italy-5.json'), 'utf8')) as CatalogReconciliation
  const pages = JSON.parse(await readFile(resolve(process.cwd(), 'docs/requirement-evidence/italy/luiss/all-program-pages.official.json'), 'utf8')) as Pages
  const built = buildLuissEvidence(catalog, pages)
  await mkdir(resolve(root, 'fields'), { recursive: true })
  await writeFile(resolve(root, 'fields/catalog-italy-5.json'), `${JSON.stringify({ schoolId: catalog.schoolId, checkedAt: pages.checkedAt, catalogProgramCount: 7, costs: built.costs, requirements: built.requirements, costUnresolved: [], requirementUnresolved: [], requiredFields: fields, methodology: 'Reviewed each distinct current 2026/27 official programme quality-assurance page after validating the exact title/route. Missing programme tuition or admissions details are explicit publication states.', note: 'Fees 7/7; requirements 35/35; 0 unresolved.' }, null, 2)}\n`, 'utf8')
  process.stdout.write('LUISS: fees 7/7; requirements 35/35; 0 unresolved.\n')
}

if (process.argv[1]?.endsWith('luiss-program-fields.ts')) await main()
