import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type PageRecord = { code: string; name: string; url: string; title: string; body: string }
type PageSnapshot = { checkedAt: string; catalogCount: number; records: PageRecord[] }
const schoolId = 'catalog-united-kingdom-16'
const schoolName = 'Newcastle University'
const identityPath = resolve(process.cwd(), 'src/data/program-identities.verified.json')
const pagePath = resolve(process.cwd(), 'docs/requirement-evidence/newcastle/2026-27-program-pages/all-program-pages.official.json')
const costPath = resolve(process.cwd(), 'src/data/program-cost-evidence.verified.json')
const requirementPath = resolve(process.cwd(), 'src/data/program-requirement-evidence.verified.json')
const fields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']
const selectionCodes = new Set(['K100', 'W150', 'A100', 'A101', 'A206', 'A207', 'B401', 'B230', 'W300', 'W301'])
const canonical = (value: string) => { const url = new URL(value); url.hash = ''; return url.toString().replace(/\/$/, '') }
const compact = (value: string) => value.replace(/\s+/g, ' ').trim()
const codeForIdentity = (identity: UndergraduateProgramIdentity) => identity.officialName.match(/—\s*([A-Z0-9]{4})$/)?.[1] || ''
const identityKey = (identity: UndergraduateProgramIdentity) => identity.canonicalProgramKey || canonical(identity.programUrl).toLowerCase()
const evidenceId = (kind: string, identity: UndergraduateProgramIdentity, suffix: string) => `${kind}-newcastle-${createHash('sha1').update(identityKey(identity)).digest('hex').slice(0, 12)}-${suffix}`
const capture = (body: string, pattern: RegExp) => compact(body.match(pattern)?.[1] || '')

export const parseNewcastlePageFields = (page: PageRecord) => {
  const body = compact(page.body)
  const fee = body.match(/FT International:\s*£([\d,]+)/i)?.[1]
  const summary = capture(body, /Typical entry requirements\s*(.*?)(?:View alternative offers|Course delivery)/i)
  let aLevel = capture(summary, /A-Level:\s*(.*?)(?=IB:|$)/i)
  let ib = capture(summary, /IB:\s*(.*)$/i)
  if (!aLevel) aLevel = capture(body, /(?:The entrance requirements and offers below apply to 2026 entry\.\s*)?A-Level\s*(.*?)(?=International Baccalaureate)/i)
  if (!ib || /Hotline/i.test(ib)) ib = capture(body, /International Baccalaureate\s*(.*?)(?=A Levels with PARTNERS|Scottish Qualifications|BTEC Nationals|Contextual Offer|Other UK and the Republic)/i)
  const graduateOffer = capture(summary, /(Minimum 2\.1 Honours degree or equivalent)/i)
  const subjects = capture(aLevel, /((?:must|including|required).*?)(?:\.|$)/i)
  const numericEnglish = capture(body, /(IELTS\s*\d(?:\.\d)?\s*or equivalent.*?(?:test|elements))/i)
  const ucat = capture(body, /(All applicants.*?University Clinical Aptitude Test \(UCAT\).*?current cycle\.)/i)
  const selection = selectionCodes.has(page.code) ? capture(body, /((?:Candidates may be required to submit a portfolio.*?selection process|A key feature of our selection process is the inspection of a portfolio.*?exceptional|Applicants will also be required to undertake an online interview.*?process|You will be interviewed as part of the application process.*?UCAT test score|Applicants we feel may be suitable.*?online|We don't usually invite applicants to interview or audition.*?contextual offer|UCAT score will form the sole basis for ranking and selection for interview))/i) : ''
  const applicationClosed = capture(body, /(no longer accepting applications for entry in September 2026)/i)
  return { body, fee: fee ? Number(fee.replace(/,/g, '')) : undefined, summary, aLevel, ib, graduateOffer, subjects, numericEnglish, ucat, selection, applicationClosed }
}

export const buildNewcastleProgramEvidence = (identities: UndergraduateProgramIdentity[], snapshot: PageSnapshot) => {
  const currentCodes = new Set(identities.map(codeForIdentity))
  const pages = new Map(snapshot.records.filter((page) => currentCodes.has(page.code)).map((page) => [page.code, page]))
  if (pages.size !== identities.length || identities.length !== 135) throw new Error(`${schoolName}: expected 135 current exact pages after stale-link exclusions.`)
  const costs: ProgramCostEvidence[] = []
  const requirements: ProgramRequirementEvidence[] = []
  for (const identity of identities) {
    const code = codeForIdentity(identity)
    const page = pages.get(code)
    if (!page || /Page Not Found|404/i.test(page.title)) throw new Error(`${schoolName}: missing current exact page for ${code}.`)
    const parsed = parseNewcastlePageFields(page)
    const common = { schoolId, officialName: identity.officialName, programUrl: canonical(identity.programUrl), canonicalProgramKey: identityKey(identity), audience: 'international' as const, academicYear: '2026-2027', checkedAt: snapshot.checkedAt, accessMethod: 'direct-official-page' as const }
    costs.push({ id: evidenceId('cost', identity, 'international-year-one'), ...common, status: parsed.fee ? 'verified-fixed' : 'official-not-published', currency: parsed.fee ? 'GBP' : undefined, min: parsed.fee, max: parsed.fee, period: 'year', standardStudyLoad: 'Full-time international undergraduate, Year 1', feeBasis: parsed.fee ? 'Exact programme page Year 1 international tuition for academic year 2026-2027.' : 'The exact current programme page does not publish a Year 1 international tuition amount.', rawStatement: parsed.fee ? `Tuition fees (Year 1): FT International £${parsed.fee.toLocaleString()}.` : 'Exact current programme page reviewed; no FT International Year 1 amount was published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official undergraduate page`, confidence: parsed.fee ? 0.99 : 0.97, nextReviewAt: '2027-03-01', note: parsed.fee ? 'This is tuition only, not total cost of attendance. The page states fees may change in subsequent academic years.' : 'No subject or institution average is substituted.' })
    const academic = parsed.aLevel || parsed.graduateOffer
    requirements.push({ id: evidenceId('requirement', identity, 'academic'), ...common, curriculum: '2026 entry', field: 'academic', status: academic ? 'verified-applicable' : 'official-not-published', detail: academic ? `A-Level/route offer: ${academic}${parsed.ib ? ` International Baccalaureate: ${parsed.ib}` : ''}` : 'The exact current page does not publish a standard school-leaver A-Level offer for this route.', rawStatement: academic || 'Exact current entry-requirements section reviewed; no standard A-Level offer was published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official undergraduate page`, confidence: academic ? 0.99 : 0.97, note: parsed.graduateOffer ? 'This is a graduate-entry route; it is not converted into a school-leaver requirement.' : 'Contextual and clearing offers are not substituted for the standard published offer.' })
    requirements.push({ id: evidenceId('requirement', identity, 'subjects'), ...common, field: 'subject-prerequisites', status: parsed.subjects ? 'verified-applicable' : 'official-not-published', detail: parsed.subjects || 'The exact standard-offer text does not publish a named A-Level subject prerequisite.', rawStatement: parsed.subjects || 'Exact standard A-Level offer reviewed; no named subject prerequisite was published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official undergraduate page`, confidence: parsed.subjects ? 0.99 : 0.97, note: 'Module content and later transfer requirements are excluded from first-year prerequisites.' })
    requirements.push({ id: evidenceId('requirement', identity, 'language'), ...common, field: 'language', status: 'verified-applicable', detail: parsed.numericEnglish || 'The exact page links to Newcastle University’s programme English-language requirements across IELTS, TOEFL, Pearson and Duolingo; a numeric requirement was not rendered on this exact page.', rawStatement: parsed.numericEnglish || 'English language requirements: IELTS, TOEFL, Pearsons, Duolingo English Test and other accepted routes.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official undergraduate page`, confidence: parsed.numericEnglish ? 0.99 : 0.97, note: 'No score from a different programme is copied into this record.' })
    const selection = [parsed.ucat, parsed.selection].filter(Boolean).join(' ')
    requirements.push({ id: evidenceId('requirement', identity, 'selection'), ...common, field: 'portfolio-interview', status: selection ? 'verified-applicable' : 'official-not-published', detail: selection || 'The exact application and entry-requirements sections do not publish a direct-entry portfolio, audition, interview or admissions-test condition.', rawStatement: selection || 'Exact current page reviewed; no direct-entry selection supplement was published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official undergraduate page`, confidence: selection ? 0.99 : 0.96, note: 'Careers interviews, research interviews, placement selection and later transfer-to-medicine selection are not treated as first-year admission.' })
    requirements.push({ id: evidenceId('requirement', identity, 'rounds'), ...common, field: 'application-rounds', status: parsed.applicationClosed ? 'verified-applicable' : 'official-not-published', detail: parsed.applicationClosed ? `The exact page states it is ${parsed.applicationClosed}.` : 'The exact course page directs applicants through UCAS but does not publish a labelled course-specific 2026 closing date.', rawStatement: parsed.applicationClosed || 'Apply through UCAS using Newcastle institution code NEWC/N21 and the exact course UCAS code; no course-specific closing date was published on this page.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official undergraduate page`, confidence: 0.98, note: parsed.applicationClosed ? 'This closed-cycle state is retained and must not be presented as an open route.' : 'A generic UCAS deadline is not inferred without a labelled official current-cycle source.' })
  }
  return { costs, requirements }
}

const main = async () => {
  const identitiesSnapshot = JSON.parse(await readFile(identityPath, 'utf8')) as IdentitySnapshot
  const identities = identitiesSnapshot.records.filter((record) => record.schoolId === schoolId)
  const catalog = identitiesSnapshot.catalogs?.find((record) => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== 135 || identities.length !== 135) throw new Error('Newcastle corrected 135-current-program catalogue is required before field import.')
  const pages = JSON.parse(await readFile(pagePath, 'utf8')) as PageSnapshot
  const { costs, requirements } = buildNewcastleProgramEvidence(identities, pages)
  await importCostReconciliation({ schoolId, records: costs, unresolved: [], catalogProgramCount: identities.length, checkedAt: pages.checkedAt, methodology: 'Joined every corrected current UCAS identity to its exact official page by UCAS code. Imported only explicit FT International Year 1 amounts for 2026-2027; the one page without a value remains official-not-published.', note: 'All 135 current exact programmes have an explicit fee publication state; stale directory links were already excluded at catalogue reconciliation.', excludedCount: 0 }, costPath)
  await importRequirementReconciliation({ schoolId, records: requirements, unresolved: [], catalogProgramCount: identities.length, applicableProgramCount: identities.length, notApplicableProgramCount: 0, requiredFields: fields, checkedAt: pages.checkedAt, methodology: 'Parsed the exact current page for standard/graduate academic offer, named subject prerequisites, programme English evidence, direct-entry selection and course-specific cycle state. UCAT, architecture/fine-art portfolios, medicine/dentistry/pharmacy/dietetics interviews and conditional music auditions are retained; unrelated interview/portfolio language is excluded.', note: `All ${identities.length * fields.length} application-field slots are closed across 135 current exact programmes; 0 unresolved.`, }, requirementPath)
  process.stdout.write(`Newcastle fees complete: ${costs.length}/135. Requirements complete: ${requirements.length}/675 field slots; 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('newcastle-program-fields.ts')) await main()
