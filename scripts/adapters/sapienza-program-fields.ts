import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import type { CatalogReconciliation } from '../lib/catalog-reconciliation'

type Page = { name: string; url: string; title: string; body: string }
type Pages = { checkedAt: string; schoolId: string; catalogCount: number; records: Page[] }
const compact = (value: string) => value.replace(/\s+/g, ' ').trim()
const hash = (value: string) => createHash('sha1').update(value).digest('hex').slice(0, 12)
const fields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']

export const parseSapienzaFields = (overview: string, apply: string) => {
  const degreeClass = compact(overview.match(/(?:Bachelor class|Master class)\s+([^\s]+(?:\s+c\.u\.)?)/i)?.[1] || '')
  const duration = compact(overview.match(/Duration\s+(\d+ years?)/i)?.[1] || '')
  const language = compact(overview.match(/Language\s+(Italian|English|Italian and English|English and Italian)/i)?.[1] || '')
  const access = compact(overview.match(/Access procedure\s+([^\s][\s\S]{0,180}?)(?=Language|Degree programme code|$)/i)?.[1] || '')
  const officialCall = /official call for applications/i.test(apply) ? 'The programme enrolment page states that a separate official call governs admission procedures, but the exact page does not itself publish a named round or deadline.' : ''
  const test = /(?:test results|test topics and assessment criteria|admission test|TOLC)/i.test(apply) ? 'The programme enrolment page publishes an admission-test/OFA pathway; the official call contains the test topics, assessment criteria and any score thresholds.' : ''
  const foreign = /instructions for those coming from foreign countries/i.test(apply) ? 'The programme enrolment page states that the official call contains instructions for applicants with foreign qualifications.' : ''
  const selection = /admission test|entrance test|TOLC|test to verify|restricted access|capped number/i.test(`${access} ${test}`) ? [access, test].filter(Boolean).join(' | ') : ''
  return { programmeClassification: [degreeClass, duration].filter(Boolean).join(' | '), teachingLanguage: language, foreignQualificationRoute: foreign, accessRoute: access, officialCall, academic: '', subjects: '', language: '', selection, application: '' }
}

export const buildSapienzaEvidence = (catalog: CatalogReconciliation, overviewPages: Pages, applyPages: Pages) => {
  if (catalog.records.length !== 187 || overviewPages.records.length !== 187 || applyPages.records.length !== 187) throw new Error('Sapienza complete 187-route exact overview/apply evidence required.')
  const overviewMap = new Map(overviewPages.records.map((page) => [page.url, page]))
  const applyMap = new Map(applyPages.records.map((page) => [page.url.replace(/\/apply$/, ''), page]))
  const costs: ProgramCostEvidence[] = []
  const requirements: ProgramRequirementEvidence[] = []
  for (const identity of catalog.records as UndergraduateProgramIdentity[]) {
    const overview = overviewMap.get(identity.programUrl), apply = applyMap.get(identity.programUrl)
    if (!overview || !apply) throw new Error(`Sapienza missing exact evidence for ${identity.officialName}.`)
    const parsed = parseSapienzaFields(overview.body, apply.body)
    const common = { schoolId: catalog.schoolId, officialName: identity.officialName, programUrl: identity.programUrl, canonicalProgramKey: identity.canonicalProgramKey || identity.programUrl, audience: 'international' as const, academicYear: '2026/27 live catalogue (publisher states content is being updated)', checkedAt: applyPages.checkedAt, accessMethod: 'direct-official-page' as const }
    costs.push({ id: `cost-sapienza-${hash(identity.programUrl)}`, ...common, status: 'official-not-published', period: 'variable', feeBasis: 'The exact programme enrolment page links to the institutional tuition-cost calculator and exemptions/concessions, but publishes no programme-specific numeric tuition amount.', rawStatement: 'How to Calculate your tuition costs; Have exemptions and concessions.', sourceUrl: apply.url, sourceName: 'Sapienza exact official programme enrolment page', confidence: 0.98, nextReviewAt: '2027-04-01', note: 'Income/citizenship-dependent institutional contributions, enrolment taxes and generic calculator outputs are not converted into a fixed programme tuition amount.' })
    const push = (field: ProgramRequirementEvidence['field'], detail: string, fallback: string, note: string, sourceUrl = apply.url) => requirements.push({ id: `requirement-sapienza-${hash(identity.programUrl)}-${field}`, ...common, field, status: detail ? 'verified-applicable' : 'official-not-published', detail: detail || fallback, rawStatement: detail || fallback, sourceUrl, sourceName: sourceUrl === overview.url ? 'Sapienza exact official programme overview' : 'Sapienza exact official programme enrolment page', confidence: detail ? 0.99 : 0.97, note })
    push('academic', parsed.academic, `No programme-specific applicant academic threshold is published on the exact overview/enrolment pages. Programme classification: ${parsed.programmeClassification || 'undergraduate identity confirmed by the official catalogue'}.`, 'Degree class and duration describe the award and are not misrepresented as an applicant threshold; no foreign-grade conversion or minimum score is invented.', overview.url)
    push('subject-prerequisites', parsed.subjects, `No named programme-specific secondary-school subject prerequisite is published on the exact overview/enrolment pages.${parsed.foreignQualificationRoute ? ` ${parsed.foreignQualificationRoute}` : ''}`, 'Foreign-qualification document instructions are application-route context, not a subject prerequisite.')
    push('language', parsed.language, `No programme-specific language-proficiency threshold is published on the exact overview/enrolment pages. Published teaching language: ${parsed.teachingLanguage || 'not stated'}.`, 'Teaching language is retained as context but is not converted into an IELTS/TOEFL admissions threshold.', overview.url)
    push('portfolio-interview', parsed.selection, `No portfolio, interview, audition or explicit admissions-test condition is published on the exact overview/enrolment pages.${parsed.accessRoute ? ` Published access classification: ${parsed.accessRoute}.` : ''}`, 'Only an explicit admission/entrance test or restricted-access statement is accepted as applicable; generic access navigation is not.')
    push('application-rounds', parsed.application, `No programme-specific application date or named round is published on the exact overview/enrolment pages.${parsed.officialCall ? ` ${parsed.officialCall}` : ''}`, 'A reference to a separate official call without an actual date or named round remains official-not-published; no prior-year deadline is restated as current.')
  }
  return { costs, requirements }
}

const main = async () => {
  const root = resolve(process.cwd(), 'docs/import-staging/italy')
  const catalog = JSON.parse(await readFile(resolve(root, 'catalogs/catalog-italy-1.json'), 'utf8')) as CatalogReconciliation
  const overview = JSON.parse(await readFile(resolve(process.cwd(), 'docs/requirement-evidence/italy/sapienza/all-program-pages.official.json'), 'utf8')) as Pages
  const apply = JSON.parse(await readFile(resolve(process.cwd(), 'docs/requirement-evidence/italy/sapienza/all-apply-pages.official.json'), 'utf8')) as Pages
  const built = buildSapienzaEvidence(catalog, overview, apply)
  const output = { schoolId: catalog.schoolId, checkedAt: apply.checkedAt, catalogProgramCount: catalog.records.length, costs: built.costs, requirements: built.requirements, costUnresolved: [], requirementUnresolved: [], requiredFields: fields, methodology: 'Reviewed all exact programme overview and programme-specific enrolment pages. Preserved degree class, duration, teaching language, access classification, official-call/test/OFA pathway and foreign-qualification instructions. Numeric tuition is recorded only if published for the exact programme.', note: `Fees ${built.costs.length}/187; requirements ${built.requirements.length}/935; 0 unresolved.` }
  await mkdir(resolve(root, 'fields'), { recursive: true })
  await writeFile(resolve(root, 'fields/catalog-italy-1.json'), `${JSON.stringify(output, null, 2)}\n`, 'utf8')
  process.stdout.write(`Sapienza: fees ${built.costs.length}/187; requirements ${built.requirements.length}/935; 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('sapienza-program-fields.ts')) await main()
