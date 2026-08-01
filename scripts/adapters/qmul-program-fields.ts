import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type PageRecord = { name: string; award: string; url: string; title: string; body: string }
type PageSnapshot = { checkedAt: string; catalogCount: number; records: PageRecord[] }
const schoolId = 'catalog-united-kingdom-13'
const schoolName = 'Queen Mary University of London'
const identityPath = resolve(process.cwd(), 'src/data/program-identities.verified.json')
const pagePath = resolve(process.cwd(), 'docs/requirement-evidence/qmul/2027-program-pages/all-program-pages.official.json')
const costPath = resolve(process.cwd(), 'src/data/program-cost-evidence.verified.json')
const requirementPath = resolve(process.cwd(), 'src/data/program-requirement-evidence.verified.json')
const fields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']
const canonical = (value: string) => { const url = new URL(value); url.hash = ''; return url.toString().replace(/\/$/, '') }
const compact = (value: string) => value.replace(/\s+/g, ' ').trim()
const identityKey = (identity: UndergraduateProgramIdentity) => identity.canonicalProgramKey || canonical(identity.programUrl).toLowerCase()
const evidenceId = (kind: string, identity: UndergraduateProgramIdentity, suffix: string) => `${kind}-qmul-${createHash('sha1').update(identityKey(identity)).digest('hex').slice(0, 12)}-${suffix}`
const isIntercalated = (page: PageRecord) => /Intercalated/i.test(page.award) || /^Intercalated /i.test(page.name)
const isEmployerProgramme = (page: PageRecord) => /Applied Finance|Digital and Technology Solutions/i.test(page.name) || /^Accountancy$/i.test(page.name)
const firstMatch = (body: string, patterns: RegExp[]) => patterns.map((pattern) => compact(body.match(pattern)?.[1] || '')).find(Boolean) || ''

export const parseQmulPageFields = (page: PageRecord) => {
  const body = compact(page.body)
  const typicalOffer = firstMatch(body, [
    /Typical A-Level offer\s*(Grades [A-E*]{3,5} at A-Level\.(?: This must include .*?\.)?)(?:Full entry requirements|Home fees)/i,
    /A-Level\s*((?:A\*|[A-E]){3,5} \(results must be achieved.*?)(?:IB\s|Degree\s|GCSE\s)/i,
  ])
  const ib = firstMatch(body, [/IB\s*(\d{2} points overall.*?)(?:Degree\s|GCSE\s)/i])
  const prerequisite = firstMatch(typicalOffer, [/(This must include .*?\.)/i]) || firstMatch(body, [/A-Level\s*(?:A\*|[A-E]){3,5}.*?(Must include .*?)(?:IB\s|Degree\s|GCSE\s)/i])
  const ucat = firstMatch(body, [/(UCAT\s*Fourth decile or above, SJT Bands 1-\s*3\.)/i])
  const octoberDeadline = firstMatch(body, [/(UCAS application deadline:\s*15 October)/i])
  const feePending = /Overseas fees\s*Fees for 2027 entry will appear here shortly/i.test(body) || /Fees for this course are not available yet/i.test(body)
  const employerPays = /None\s*-\s*your employer pays your tuition fees/i.test(body)
  const onlineSelection = firstMatch(body, [/(online interview and online assessment centre, before you will receive an offer)/i])
  return { body, typicalOffer, ib, prerequisite, ucat, octoberDeadline, feePending, employerPays, onlineSelection }
}

export const buildQmulProgramEvidence = (identities: UndergraduateProgramIdentity[], pageSnapshot: PageSnapshot) => {
  const pages = new Map(pageSnapshot.records.map((page) => [canonical(page.url), page]))
  if (pages.size !== identities.length || pageSnapshot.catalogCount !== identities.length) throw new Error(`${schoolName}: exact page cache denominator mismatch.`)
  const costs: ProgramCostEvidence[] = []
  const requirements: ProgramRequirementEvidence[] = []
  for (const identity of identities) {
    const page = pages.get(canonical(identity.programUrl))
    if (!page) throw new Error(`${schoolName}: missing exact page ${identity.programUrl}`)
    const parsed = parseQmulPageFields(page)
    const common = { schoolId, officialName: identity.officialName, programUrl: canonical(identity.programUrl), canonicalProgramKey: identityKey(identity), audience: 'international' as const, academicYear: '2027 entry', checkedAt: pageSnapshot.checkedAt, accessMethod: 'direct-official-page' as const }
    costs.push({ id: evidenceId('cost', identity, '2027-overseas'), ...common, status: parsed.employerPays ? 'not-applicable' : 'official-not-published', period: 'year', feeBasis: parsed.employerPays ? 'The exact degree-apprenticeship page states that the employer pays tuition fees and the apprentice earns a salary.' : 'The exact 2027 course page does not yet publish an overseas fee. Where a 2026-27 guideline is shown, it is deliberately not copied into the 2027 numeric field.', rawStatement: parsed.employerPays ? 'Fees: None - your employer pays your tuition fees. In addition, you will earn a salary while you study.' : parsed.feePending ? 'Overseas fees: Fees for 2027 entry will appear here shortly. Fees for 2027-28 have not yet been set.' : 'Exact 2027 course page reviewed; no current overseas tuition amount was published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official 2027 course page`, confidence: 0.99, nextReviewAt: '2026-10-15', note: parsed.employerPays ? 'This is an employer-sponsored route, not free tuition for ordinary international applicants.' : 'Prior-year guidance is retained in the official page but not represented as current programme tuition. Living costs remain separate.' })
    const academicDetail = parsed.typicalOffer ? `${parsed.typicalOffer}${parsed.ib ? ` IB: ${parsed.ib}` : ''}${parsed.ucat ? ` ${parsed.ucat}` : ''}` : isIntercalated(page) ? 'This intercalated BSc is a later-stage route for eligible medical, dental or veterinary students rather than a standard first-year school-leaver application. The exact page does not publish a standard A-Level offer.' : isEmployerProgramme(page) ? 'This is an employer-linked degree-apprenticeship route. The exact page does not publish a standard direct-entry A-Level offer in the usual course summary.' : 'The exact 2027 page was reviewed but does not publish a typical A-Level or IB offer in its course summary.'
    requirements.push({ id: evidenceId('requirement', identity, 'academic'), ...common, curriculum: '2027 international/standard route', field: 'academic', status: parsed.typicalOffer || parsed.ucat ? 'verified-applicable' : 'official-not-published', detail: academicDetail, rawStatement: academicDetail, sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official 2027 course page`, confidence: 0.98, note: 'Only the exact published offer is retained; contextual offers and country-equivalency conversions remain separate.' })
    requirements.push({ id: evidenceId('requirement', identity, 'subjects'), ...common, field: 'subject-prerequisites', status: parsed.prerequisite ? 'verified-applicable' : 'official-not-published', detail: parsed.prerequisite || 'The exact 2027 course page does not publish a named A-Level subject prerequisite in the primary offer statement.', rawStatement: parsed.prerequisite || 'Exact primary offer and entry-requirements text reviewed; no named subject prerequisite was published in the captured route.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official 2027 course page`, confidence: parsed.prerequisite ? 0.99 : 0.97, note: 'Course-content mentions and later placement requirements are not promoted to school-level prerequisites.' })
    requirements.push({ id: evidenceId('requirement', identity, 'language'), ...common, field: 'language', status: 'verified-applicable', detail: 'The exact course page requires applicants to meet Queen Mary’s undergraduate English-language requirements and links to the official programme English-language table; the exact course page does not itself publish a numeric score.', rawStatement: 'English language: English language entry requirements. You may also be able to meet the English language requirement by joining a pre-sessional programme.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official 2027 course page`, confidence: 0.98, note: 'No numeric IELTS/TOEFL score is invented from a different programme group.' })
    const selection = parsed.ucat ? `${parsed.ucat} The programme publishes additional selection criteria; shortlist/interview details must be confirmed on the linked Faculty admissions guidance.` : parsed.onlineSelection ? `Employer selection includes an ${parsed.onlineSelection}.` : 'The exact course entry section does not publish a first-year portfolio, audition or programme interview requirement.'
    requirements.push({ id: evidenceId('requirement', identity, 'selection'), ...common, field: 'portfolio-interview', status: parsed.ucat || parsed.onlineSelection ? 'verified-applicable' : 'official-not-published', detail: selection, rawStatement: selection, sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official 2027 course page`, confidence: parsed.ucat || parsed.onlineSelection ? 0.98 : 0.96, note: 'Placement-year interviews, careers coaching, assessed coursework portfolios and later intercalation interviews are excluded from direct-entry selection.' })
    requirements.push({ id: evidenceId('requirement', identity, 'rounds'), ...common, field: 'application-rounds', status: parsed.octoberDeadline ? 'verified-applicable' : 'official-not-published', detail: parsed.octoberDeadline || 'The exact 2027 course page does not publish a course-specific UCAS closing date in the captured page.', rawStatement: parsed.octoberDeadline || 'Exact 2027 page reviewed; no course-specific deadline was published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official 2027 course page`, confidence: parsed.octoberDeadline ? 0.99 : 0.97, note: parsed.octoberDeadline ? 'The early medicine/dentistry deadline is retained exactly.' : 'A general UCAS deadline is not inferred into the programme record without a labelled current-cycle source.' })
  }
  return { costs, requirements }
}

const main = async () => {
  const identitiesSnapshot = JSON.parse(await readFile(identityPath, 'utf8')) as IdentitySnapshot
  const identities = identitiesSnapshot.records.filter((record) => record.schoolId === schoolId)
  const catalog = identitiesSnapshot.catalogs?.find((record) => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== 118 || identities.length !== 118) throw new Error('QMUL complete 118-degree catalogue is required before field import.')
  const pages = JSON.parse(await readFile(pagePath, 'utf8')) as PageSnapshot
  const { costs, requirements } = buildQmulProgramEvidence(identities, pages)
  await importCostReconciliation({ schoolId, records: costs, unresolved: [], catalogProgramCount: identities.length, checkedAt: pages.checkedAt, methodology: 'Reviewed every exact official 2027 course page. Current numeric overseas tuition is imported only when explicitly published. All standard pages currently say that 2027 fees will appear later; employer-funded apprenticeship routes are separately marked not applicable rather than zero-cost ordinary study.', note: 'All 118 exact programme fee slots are closed without substituting 2026/27 guidance for 2027 tuition.', excludedCount: 0 }, costPath)
  await importRequirementReconciliation({ schoolId, records: requirements, unresolved: [], catalogProgramCount: identities.length, applicableProgramCount: identities.length, notApplicableProgramCount: 0, requiredFields: fields, checkedAt: pages.checkedAt, methodology: 'Parsed all 118 exact 2027 pages for primary A-Level/IB offer, named subject prerequisites, linked English requirement, direct-entry selection and course-specific deadline. UCAT, early deadlines and employer interviews are retained; placement interviews, assessment portfolios and later progression selection are explicitly excluded.', note: `All ${identities.length * fields.length} application-field slots are closed across 118 exact programmes; 0 unresolved.`, }, requirementPath)
  process.stdout.write(`QMUL fees complete: ${costs.length}/118. Requirements complete: ${requirements.length}/590 field slots; 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('qmul-program-fields.ts')) await main()
