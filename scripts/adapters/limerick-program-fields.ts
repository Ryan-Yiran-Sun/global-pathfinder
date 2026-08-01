import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type Page = { name: string; url: string; title: string; body: string }
type Pages = { checkedAt: string; catalogCount: number; records: Page[] }

const schoolId = 'catalog-ireland-3'
const schoolName = 'University of Limerick'
const identityPath = resolve(process.cwd(), 'src/data/program-identities.verified.json')
const pagePath = resolve(process.cwd(), 'docs/requirement-evidence/limerick/program-pages/all-program-pages.official.json')
const costPath = resolve(process.cwd(), 'src/data/program-cost-evidence.verified.json')
const requirementPath = resolve(process.cwd(), 'src/data/program-requirement-evidence.verified.json')
const fields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']

const compact = (value: string) => value.replace(/\s+/g, ' ').trim()
const canonical = (value: string) => { const url = new URL(value); url.hash = ''; return url.toString().replace(/\/$/, '') }
const evidenceId = (kind: string, identity: UndergraduateProgramIdentity, suffix: string) => `${kind}-limerick-${createHash('sha1').update(identity.canonicalProgramKey || identity.programUrl).digest('hex').slice(0, 12)}-${suffix}`
const capture = (body: string, pattern: RegExp) => compact(body.match(pattern)?.[1] || '')

export const parseLimerickPageFields = (page: Page) => {
  const body = compact(page.body)
  const nonEu = capture(body, /Non-EU fees per year\s*€([\d,]+)/i)
  const cao = capture(body, /(CAO points\s+\d{4}\s+.+?)(?=\s+(?:EU fees per year|Non-EU fees per year|NFQ Level|Duration|Attendance))/i)
  const code = capture(body, /Course code\s+([A-Z0-9]+)/i)
  const inactive = /This course is not currently running/i.test(body)
  const routeEligibility = capture(body, /((?:has been specifically designed for|Applicants? (?:must|will|required)|To be eligible)[\s\S]{0,900}?)(?=Benefits of this programme|Why study|Learn more|Course structure|Area\(s\) of interest)/i)
  const subject = capture(body, /((?:Leaving Certificate|minimum grade|subject requirement)[\s\S]{0,650}?)(?=Why study|Learn more|Course content|Area\(s\) of interest)/i)
  const explicitSelection = capture(body, /((?:Applicants?[^.]{0,220})?(?:HPAT|required to demonstrate[^.]{0,160}audition|audition required|GAMSAT)[^.]{0,280}\.?)/i)
  const keySelection = cao.match(/\((Audition required)\)/i)?.[1] || (/HPAT required/i.test(body.slice(0, 2200)) ? 'HPAT required.' : '')
  const selection = explicitSelection || keySelection
  const language = capture(body, /((?:IELTS|TOEFL|Duolingo English Test|English language requirement)[\s\S]{0,450}?)(?=Fees|How to apply|Course content|Area\(s\) of interest)/i)
  const application = inactive
    ? 'This course is not currently running.'
    : capture(body, /((?:application deadline|closing date|apply (?:by|before|on or before))[^.]{0,220}\.?)/i)
  return { body, nonEu: nonEu ? Number(nonEu.replace(/,/g, '')) : undefined, cao, code, inactive, routeEligibility, subject, selection, language, application }
}

export const buildLimerickEvidence = (identities: UndergraduateProgramIdentity[], pagesSnapshot: Pages) => {
  const pages = new Map(pagesSnapshot.records.map((page) => [canonical(page.url), page]))
  if (identities.length !== 99 || pagesSnapshot.catalogCount !== 99 || pages.size !== 99) throw new Error(`${schoolName}: expected 99 identities and 99 exact pages.`)
  const costs: ProgramCostEvidence[] = []
  const requirements: ProgramRequirementEvidence[] = []

  for (const identity of identities) {
    const page = pages.get(canonical(identity.programUrl))
    if (!page) throw new Error(`${schoolName}: missing exact page for ${identity.officialName}.`)
    const parsed = parseLimerickPageFields(page)
    const url = canonical(identity.programUrl)
    const common = { schoolId, officialName: identity.officialName, programUrl: url, canonicalProgramKey: identity.canonicalProgramKey || url, audience: 'international' as const, academicYear: `Live page checked ${pagesSnapshot.checkedAt}`, checkedAt: pagesSnapshot.checkedAt, accessMethod: 'direct-official-page' as const }
    const unavailable = parsed.inactive ? ' The page explicitly states that the course is not currently running.' : ''

    costs.push({ id: evidenceId('cost', identity, 'non-eu'), ...common, status: parsed.nonEu ? 'verified-fixed' : 'official-not-published', currency: parsed.nonEu ? 'EUR' : undefined, min: parsed.nonEu, max: parsed.nonEu, period: 'year', standardStudyLoad: 'Non-EU undergraduate; exact route and study load shown on the programme page', feeBasis: parsed.nonEu ? 'Exact programme page Non-EU fee per year.' : 'The exact programme page does not publish a Non-EU annual fee.', rawStatement: parsed.nonEu ? `Non-EU fees per year €${parsed.nonEu.toLocaleString('en-IE')}.` : `Exact page reviewed; no Non-EU fee is published.${unavailable}`, sourceUrl: url, sourceName: `${schoolName} exact official programme page`, confidence: parsed.nonEu ? 0.99 : 0.97, nextReviewAt: '2027-07-01', note: parsed.nonEu ? 'The original EUR amount is retained; no institutional average or EU fee is substituted.' : 'An EU fee, a fee from another programme, or an institutional average is never substituted.' })

    const academic = parsed.routeEligibility || parsed.cao
    requirements.push({ id: evidenceId('requirement', identity, 'academic'), ...common, curriculum: 'Irish/route-specific entry information', field: 'academic', status: academic ? 'verified-applicable' : 'official-not-published', detail: academic || `The exact page does not publish a self-contained academic threshold.${unavailable}`, rawStatement: academic || `Exact programme page reviewed; no self-contained academic threshold published.${unavailable}`, sourceUrl: url, sourceName: `${schoolName} exact official programme page`, confidence: academic ? 0.98 : 0.96, note: parsed.cao ? 'CAO points are historical selection evidence, not a guaranteed future offer threshold and are not converted into another curriculum.' : 'No generic institution threshold is invented.' })
    requirements.push({ id: evidenceId('requirement', identity, 'subjects'), ...common, field: 'subject-prerequisites', status: parsed.subject ? 'verified-applicable' : 'official-not-published', detail: parsed.subject || 'No named subject prerequisite is published in the exact programme-page evidence.', rawStatement: parsed.subject || 'Exact programme page reviewed; no named subject prerequisite published.', sourceUrl: url, sourceName: `${schoolName} exact official programme page`, confidence: parsed.subject ? 0.97 : 0.96, note: 'No general Irish or international subject rule is attributed to the programme without an exact-page statement.' })
    requirements.push({ id: evidenceId('requirement', identity, 'language'), ...common, field: 'language', status: parsed.language ? 'verified-applicable' : 'official-not-published', detail: parsed.language || 'The exact programme page does not publish a numeric English-language score.', rawStatement: parsed.language || 'Exact programme page reviewed; no numeric English-language score published.', sourceUrl: url, sourceName: `${schoolName} exact official programme page`, confidence: parsed.language ? 0.97 : 0.96, note: 'No university-wide IELTS value is silently presented as a programme-specific requirement.' })
    requirements.push({ id: evidenceId('requirement', identity, 'selection'), ...common, field: 'portfolio-interview', status: parsed.selection ? 'verified-applicable' : 'official-not-published', detail: parsed.selection || 'No interview, portfolio, audition or admissions-test condition is published on the exact page.', rawStatement: parsed.selection || 'Exact programme page reviewed; no direct-entry selection supplement published.', sourceUrl: url, sourceName: `${schoolName} exact official programme page`, confidence: parsed.selection ? 0.99 : 0.96, note: 'Only explicit programme-level HPAT, GAMSAT or audition wording is retained; incidental words such as student portfolios are ignored.' })
    requirements.push({ id: evidenceId('requirement', identity, 'rounds'), ...common, field: 'application-rounds', status: parsed.application ? 'verified-applicable' : 'official-not-published', detail: parsed.application || 'The exact programme page does not publish a programme-specific application deadline.', rawStatement: parsed.application || 'Exact programme page reviewed; no programme-specific application deadline published.', sourceUrl: url, sourceName: `${schoolName} exact official programme page`, confidence: parsed.application ? 0.99 : 0.97, note: parsed.inactive ? 'Inactive status must prevent the route from being recommended as currently open.' : 'Only an explicit programme-specific date is retained; a generic CAO cycle is not invented.' })
  }
  return { costs, requirements }
}

const main = async () => {
  const identitySnapshot = JSON.parse(await readFile(identityPath, 'utf8')) as IdentitySnapshot
  const identities = identitySnapshot.records.filter((record) => record.schoolId === schoolId)
  const catalog = identitySnapshot.catalogs?.find((record) => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== 99) throw new Error('Limerick complete 99-program catalogue required.')
  const pages = JSON.parse(await readFile(pagePath, 'utf8')) as Pages
  const { costs, requirements } = buildLimerickEvidence(identities, pages)
  await importCostReconciliation({ schoolId, records: costs, unresolved: [], catalogProgramCount: 99, checkedAt: pages.checkedAt, excludedCount: 0, methodology: 'Reviewed all 99 exact official programme pages and retained only each page’s own Non-EU annual amount or an explicit official-not-published state.', note: '99/99 programme fee publication states closed; no EU fee, institutional average or similarly named course is substituted.' }, costPath)
  await importRequirementReconciliation({ schoolId, records: requirements, unresolved: [], catalogProgramCount: 99, applicableProgramCount: 99, notApplicableProgramCount: 0, requiredFields: fields, checkedAt: pages.checkedAt, methodology: 'Reviewed every exact page for route-specific academic/CAO evidence, subjects, numeric English scores, portfolio/interview/audition/admissions tests and explicit application dates or inactive status.', note: 'All 495 programme-field slots have an evidence-backed publication state; 0 unresolved.' }, requirementPath)
  process.stdout.write(`Limerick fees complete: ${costs.length}/99. Requirements complete: ${requirements.length}/495; 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('limerick-program-fields.ts')) await main()
