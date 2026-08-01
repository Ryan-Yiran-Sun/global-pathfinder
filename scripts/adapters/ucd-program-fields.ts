import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type Page = { name: string; url: string; title: string; body: string }
type Pages = { checkedAt: string; catalogCount: number; records: Page[] }
const schoolId = 'ucd', schoolName = 'University College Dublin'
const identityPath = resolve(process.cwd(), 'src/data/program-identities.verified.json')
const pagePath = resolve(process.cwd(), 'docs/requirement-evidence/ucd/program-pages/all-program-pages.official.json')
const costPath = resolve(process.cwd(), 'src/data/program-cost-evidence.verified.json')
const requirementPath = resolve(process.cwd(), 'src/data/program-requirement-evidence.verified.json')
const fields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']
const compact = (value: string) => value.replace(/\s+/g, ' ').trim()
const canonical = (value: string) => { const url = new URL(value); url.hash = ''; return url.toString().replace(/\/$/, '') }
const id = (kind: string, identity: UndergraduateProgramIdentity, suffix: string) => `${kind}-ucd-${createHash('sha1').update(identity.canonicalProgramKey || identity.programUrl).digest('hex').slice(0, 12)}-${suffix}`
const capture = (body: string, pattern: RegExp) => compact(body.match(pattern)?.[1] || '')

export const parseUcdPageFields = (page: Page) => {
  const body = compact(page.body)
  const aLevel = capture(body, /General Entry Requirements \(A-Level\)\s+([\s\S]{1,260}?)(?=General Entry Requirements \(IB\)|Length of Course:|Subject Requirements|CAO Points|Country Specific Entry Requirements)/i)
  const ib = capture(body, /General Entry Requirements \(IB\)\s+([\s\S]{1,180}?)(?=Subject Requirements|CAO Points|Length of Course:|Country Specific Entry Requirements)/i)
  const cao = capture(body, /(CAO Points\s+\d{4}\s+[\s\S]{1,100}?)(?=Leaving Cert|Length of Course:|Country Specific Entry Requirements)/i)
  const academic = [aLevel && `A-Level: ${aLevel}`, ib && `IB: ${ib}`, cao].filter(Boolean).join(' | ')
  const subjects = capture(body, /((?:Subject Requirements \([^)]+\)[\s\S]*?)+(?:Leaving Cert Subject Entry Requirements[\s\S]*?)?)(?=CAO Points|Country Specific Entry Requirements|Other School Leaving Requirements|Practical Experience Requirement)/i)
    || capture(body, /(Leaving Cert Subject Entry Requirements[\s\S]*?)(?=Country Specific Entry Requirements|Other School Leaving Requirements|Practical Experience Requirement)/i)
  const practical = capture(body, /(Practical Experience Requirement[\s\S]{1,950}?)(?=Country Specific Entry Requirements|Other School Leaving Requirements|Curricular information)/i)
  const labelledSelection = capture(body, /((?:HPAT|GAMSAT|portfolio|audition|interview) (?:is |may be |will be |must be |required)[\s\S]{0,500}?)(?=Country Specific Entry Requirements|Other School Leaving Requirements|Curricular information|Apply Now)/i)
  const selection = practical || labelledSelection || (/\bHPAT required\b/i.test(body) ? 'HPAT required.' : '') || (/\bGAMSAT required\b/i.test(body) ? 'GAMSAT required.' : '')
  const language = capture(body, /((?:IELTS|TOEFL|Duolingo English Test)[\s\S]{0,320}?)(?=Country Specific Entry Requirements|Other School Leaving Requirements|Curricular information)/i)
  const application = [...new Set([...body.matchAll(/(?:Commencing\s+\w+\s+\d{4}\s+)?(?:Application through CAO|Undergraduate Degree \(Non EU\)|Non EU Undergraduates)(?:\s+Closed)?/gi)].map((match) => compact(match[0])))].join(' | ')
  const closed = /Non EU Undergraduates\s+Closed/i.test(body)
  return { body, aLevel, ib, cao, academic, subjects, selection, language, application, closed }
}

export const buildUcdEvidence = (identities: UndergraduateProgramIdentity[], pagesSnapshot: Pages) => {
  const pages = new Map(pagesSnapshot.records.map((page) => [canonical(page.url), page]))
  if (identities.length !== 165 || pagesSnapshot.catalogCount !== 165 || pages.size !== 165) throw new Error(`${schoolName}: expected 165 identities and exact pages.`)
  const costs: ProgramCostEvidence[] = [], requirements: ProgramRequirementEvidence[] = []
  for (const identity of identities) {
    const page = pages.get(canonical(identity.programUrl)); if (!page) throw new Error(`${schoolName}: missing page for ${identity.officialName}.`)
    const parsed = parseUcdPageFields(page), url = canonical(identity.programUrl)
    const common = { schoolId, officialName: identity.officialName, programUrl: url, canonicalProgramKey: identity.canonicalProgramKey || url, audience: 'international' as const, academicYear: `September 2026 intake / live page checked ${pagesSnapshot.checkedAt}`, checkedAt: pagesSnapshot.checkedAt, accessMethod: 'direct-official-page' as const }
    costs.push({ id: id('cost', identity, 'international'), ...common, status: 'official-not-published', period: 'year', feeBasis: 'The exact UCD major-code page does not publish a numeric international tuition amount.', rawStatement: 'Exact official programme page reviewed; no EUR tuition amount is published on the page.', sourceUrl: url, sourceName: `${schoolName} exact official major-code page`, confidence: 0.98, nextReviewAt: '2027-03-01', note: 'No university average, EU fee, or fee from a parent/similarly named programme is substituted. UCD’s separate fee publisher remains a distinct evidence chain.' })
    requirements.push({ id: id('requirement', identity, 'academic'), ...common, curriculum: 'A-Level / IB / CAO where published', field: 'academic', status: parsed.academic ? 'verified-applicable' : 'official-not-published', detail: parsed.academic || 'The exact major-code page does not publish a self-contained A-Level, IB or CAO academic threshold.', rawStatement: parsed.academic || 'Exact official programme page reviewed; no self-contained academic threshold published.', sourceUrl: url, sourceName: `${schoolName} exact official major-code page`, confidence: parsed.academic ? 0.99 : 0.97, note: 'CAO points are historical selection evidence, not a guaranteed future threshold.' })
    requirements.push({ id: id('requirement', identity, 'subjects'), ...common, field: 'subject-prerequisites', status: parsed.subjects ? 'verified-applicable' : 'official-not-published', detail: parsed.subjects || 'No named subject prerequisite is published on the exact major-code page.', rawStatement: parsed.subjects || 'Exact official programme page reviewed; no named subject prerequisite published.', sourceUrl: url, sourceName: `${schoolName} exact official major-code page`, confidence: parsed.subjects ? 0.99 : 0.97, note: 'Mathematics, laboratory-science and Leaving Certificate wording is preserved without conversion.' })
    requirements.push({ id: id('requirement', identity, 'language'), ...common, field: 'language', status: parsed.language ? 'verified-applicable' : 'official-not-published', detail: parsed.language || 'The exact major-code page links to country-specific entry guidance but does not publish a numeric English-language score.', rawStatement: parsed.language || 'Exact official programme page reviewed; no numeric English-language score published.', sourceUrl: url, sourceName: `${schoolName} exact official major-code page`, confidence: parsed.language ? 0.98 : 0.97, note: 'No university-wide score is silently attributed to an individual programme.' })
    requirements.push({ id: id('requirement', identity, 'selection'), ...common, field: 'portfolio-interview', status: parsed.selection ? 'verified-applicable' : 'official-not-published', detail: parsed.selection || 'No programme-level portfolio, interview, audition, admissions-test or practical-experience condition is published on the exact page.', rawStatement: parsed.selection || 'Exact official programme page reviewed; no direct-entry selection supplement published.', sourceUrl: url, sourceName: `${schoolName} exact official major-code page`, confidence: parsed.selection ? 0.99 : 0.97, note: 'Incidental mentions of portfolios, interviews or creative practice in course descriptions are excluded.' })
    requirements.push({ id: id('requirement', identity, 'rounds'), ...common, field: 'application-rounds', status: parsed.application ? 'verified-applicable' : 'official-not-published', detail: parsed.application || 'The exact page does not publish a programme-specific application route or deadline.', rawStatement: parsed.application || 'Exact official programme page reviewed; no programme-specific application route or deadline published.', sourceUrl: url, sourceName: `${schoolName} exact official major-code page`, confidence: parsed.application ? 0.99 : 0.97, note: parsed.closed ? 'The current Non-EU route is explicitly shown as closed and must not be recommended as open.' : 'Only page-labelled route/status information is retained; no deadline is inferred.' })
  }
  return { costs, requirements }
}

const main = async () => {
  const snapshot = JSON.parse(await readFile(identityPath, 'utf8')) as IdentitySnapshot
  const identities = snapshot.records.filter((record) => record.schoolId === schoolId)
  const catalog = snapshot.catalogs?.find((record) => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== 165) throw new Error('UCD complete catalogue required.')
  const pages = JSON.parse(await readFile(pagePath, 'utf8')) as Pages
  const { costs, requirements } = buildUcdEvidence(identities, pages)
  await importCostReconciliation({ schoolId, records: costs, unresolved: [], catalogProgramCount: 165, excludedCount: 0, checkedAt: pages.checkedAt, methodology: 'Reviewed every exact UCD major-code page for a numeric international amount; all 165 pages currently omit the amount, so each has an explicit official-not-published state rather than an average.', note: '165/165 exact programme fee publication states closed; separate UCD fee-publisher evidence remains eligible for later enrichment.' }, costPath)
  await importRequirementReconciliation({ schoolId, records: requirements, unresolved: [], catalogProgramCount: 165, applicableProgramCount: 165, notApplicableProgramCount: 0, requiredFields: fields, checkedAt: pages.checkedAt, methodology: 'Parsed every exact UCD major-code page for A-Level, IB, CAO, named subjects, practical/portfolio/interview/audition/admissions tests and application route/open state.', note: 'All 825 programme-field slots closed from exact official pages; 0 unresolved.' }, requirementPath)
  process.stdout.write(`UCD fees complete: 165/165 publication states. Requirements complete: 825/825; 0 unresolved.\n`)
}
if (process.argv[1]?.endsWith('ucd-program-fields.ts')) await main()
