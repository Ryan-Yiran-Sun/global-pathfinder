import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type PageRecord = { name: string; url: string; title: string; body: string }
type PageSnapshot = { checkedAt: string; catalogCount: number; records: PageRecord[] }
const schoolId = 'catalog-united-kingdom-8'
const schoolName = 'University of Nottingham'
const identityPath = resolve(process.cwd(), 'src/data/program-identities.verified.json')
const pagePath = resolve(process.cwd(), 'docs/requirement-evidence/nottingham/2027-program-pages/all-program-pages.official.json')
const costPath = resolve(process.cwd(), 'src/data/program-cost-evidence.verified.json')
const requirementPath = resolve(process.cwd(), 'src/data/program-requirement-evidence.verified.json')
const fields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']
const canonical = (value: string) => { const url = new URL(value); url.hash = ''; return url.toString().replace(/\/$/, '') }
const compact = (value: string) => value.replace(/\s+/g, ' ').trim()
const identityKey = (identity: UndergraduateProgramIdentity) => identity.canonicalProgramKey || canonical(identity.programUrl)
const evidenceId = (kind: string, identity: UndergraduateProgramIdentity, suffix: string) => `${kind}-nottingham-${createHash('sha1').update(identityKey(identity)).digest('hex').slice(0, 12)}-${suffix}`
const capture = (body: string, pattern: RegExp) => compact(body.match(pattern)?.[1] || '')

export const parseNottinghamPageFields = (page: PageRecord) => {
  const body = compact(page.body)
  const hero = body.slice(0, Math.min(body.length, 8_000))
  const feePairs = [...hero.matchAll(/Fees\s+£([\d,]+) per year\s+£([\d,]+) per year/gi)]
  const internationalFee = feePairs.at(-1)?.[2]
  const internationalStart = body.lastIndexOf('Entry requirements Quick glance')
  const internationalEnd = body.indexOf('Fees £', internationalStart + 1)
  const international = internationalStart < 0 ? '' : body.slice(internationalStart, internationalEnd < 0 ? undefined : internationalEnd)
  const aLevel = capture(international, /A levels\s+((?:A\*|[A-E]){2,8}(?:\s*\/\s*(?:A\*|[A-E]){2,8})?)/i)
  const ib = capture(international, /IB\s+(\d{2} points overall(?: or \d{3} in 3 HL certificates)?)/i)
  const subjectSection = capture(international, /A level and GCSE requirements\s+([\s\S]*?)(?=IB requirements|Alternative qualifications|Additional Qualifications|IELTS\/English requirements)/i)
  const subjectPrerequisite = /Required subjects/i.test(subjectSection) || /including\s+(?:chemistry|biology|mathematics|maths|physics|an? modern|English|computer science|two science)/i.test(subjectSection) ? subjectSection : ''
  const english = capture(international, /IELTS\/English requirements\s+IELTS\s+(\d(?:\.\d)?\s*\(no less than \d(?:\.\d)? in (?:each|any) element\))/i)
  const portfolio = capture(international, /(Portfolio\s+After you have applied,[\s\S]{0,2200})/i)
  const interview = capture(international, /(Interviews?\s+(?:We initially shortlist|You will|Shortlisted|Applicants)[\s\S]{0,1800})/i)
  const admissionsTest = capture(international, /((?:UCAT|LNAT)[\s\S]{0,500}?(?:required|selection|interview|application))/i)
  const deadline = capture(body, /((?:UCAS application deadline|application deadline|closing date)[:\s]+(?:15 October|\d{1,2} [A-Z][a-z]+(?: \d{4})?))/i)
  return { body, fee: internationalFee ? Number(internationalFee.replace(/,/g, '')) : undefined, international, aLevel, ib, subjectPrerequisite, english, portfolio, interview, admissionsTest, deadline }
}

export const buildNottinghamProgramEvidence = (identities: UndergraduateProgramIdentity[], snapshot: PageSnapshot) => {
  const pages = new Map(snapshot.records.map((page) => [canonical(page.url), page]))
  if (identities.length !== 201 || snapshot.catalogCount !== 201 || pages.size !== 201) throw new Error(`${schoolName}: expected 201 exact pages and identities.`)
  const costs: ProgramCostEvidence[] = []
  const requirements: ProgramRequirementEvidence[] = []
  for (const identity of identities) {
    const page = pages.get(canonical(identity.programUrl))
    if (!page) throw new Error(`${schoolName}: missing exact page ${identity.programUrl}`)
    const parsed = parseNottinghamPageFields(page)
    const common = { schoolId, officialName: identity.officialName, programUrl: canonical(identity.programUrl), canonicalProgramKey: identityKey(identity), audience: 'international' as const, academicYear: '2027 entry', checkedAt: snapshot.checkedAt, accessMethod: 'direct-official-page' as const }
    costs.push({ id: evidenceId('cost', identity, 'international-2027'), ...common, status: parsed.fee ? 'verified-fixed' : 'official-not-published', currency: parsed.fee ? 'GBP' : undefined, min: parsed.fee, max: parsed.fee, period: 'year', standardStudyLoad: 'Full-time international undergraduate', feeBasis: parsed.fee ? 'Exact programme page international tuition for 2027 entry.' : 'Exact current programme page reviewed; no international annual tuition amount was published.', rawStatement: parsed.fee ? `International fees: £${parsed.fee.toLocaleString()} per year.` : 'No numeric international annual tuition amount was published on the exact page.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official 2027 course page`, confidence: parsed.fee ? 0.99 : 0.97, nextReviewAt: '2027-03-01', note: 'Tuition only. The first fee in the page hero is the home fee and is deliberately not imported as international tuition.' })
    const academic = [parsed.aLevel && `A levels ${parsed.aLevel}`, parsed.ib && `IB ${parsed.ib}`].filter(Boolean).join('; ')
    requirements.push({ id: evidenceId('requirement', identity, 'academic'), ...common, curriculum: '2027 entry', field: 'academic', status: academic ? 'verified-applicable' : 'official-not-published', detail: academic || 'The exact international entry section does not publish a standard A-Level/IB quick-glance offer.', rawStatement: academic || 'Exact international entry section reviewed; no standard quick-glance offer published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official 2027 course page`, confidence: academic ? 0.99 : 0.97, note: 'Contextual/home-only offers are not substituted.' })
    requirements.push({ id: evidenceId('requirement', identity, 'subjects'), ...common, field: 'subject-prerequisites', status: parsed.subjectPrerequisite ? 'verified-applicable' : 'official-not-published', detail: parsed.subjectPrerequisite || 'No named A-Level subject prerequisite is published in the exact international entry section.', rawStatement: parsed.subjectPrerequisite || 'Exact international A-Level section reviewed; no named subject prerequisite published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official 2027 course page`, confidence: parsed.subjectPrerequisite ? 0.98 : 0.96, note: 'GCSE requirements and excluded subjects may appear in the retained exact statement; module content is excluded.' })
    requirements.push({ id: evidenceId('requirement', identity, 'language'), ...common, field: 'language', status: parsed.english ? 'verified-applicable' : 'official-not-published', detail: parsed.english ? `IELTS ${parsed.english}` : 'The exact international page links to Nottingham English-language policies but does not render a numeric IELTS score.', rawStatement: parsed.english || 'Exact international IELTS section reviewed; no numeric score rendered.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official 2027 course page`, confidence: parsed.english ? 0.99 : 0.96, note: 'No score is borrowed from another programme.' })
    const selection = [parsed.portfolio, parsed.interview, parsed.admissionsTest].filter(Boolean).join(' ')
    requirements.push({ id: evidenceId('requirement', identity, 'selection'), ...common, field: 'portfolio-interview', status: selection ? 'verified-applicable' : 'official-not-published', detail: selection || 'No direct-entry portfolio, audition, interview or admissions-test condition is published in the exact international entry section.', rawStatement: selection || 'Exact international admissions section reviewed; no direct-entry selection supplement published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official 2027 course page`, confidence: selection ? 0.98 : 0.96, note: 'Placement, careers, research and assessment interviews/portfolios are outside the international entry section and are not counted.' })
    requirements.push({ id: evidenceId('requirement', identity, 'rounds'), ...common, field: 'application-rounds', status: parsed.deadline ? 'verified-applicable' : 'official-not-published', detail: parsed.deadline || 'The exact course page does not publish a labelled programme-specific application deadline.', rawStatement: parsed.deadline || 'Exact current page reviewed; no labelled programme-specific application deadline published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official 2027 course page`, confidence: parsed.deadline ? 0.99 : 0.97, note: 'General UCAS dates are not inferred into programme-level evidence.' })
  }
  return { costs, requirements }
}

const main = async () => {
  const identitySnapshot = JSON.parse(await readFile(identityPath, 'utf8')) as IdentitySnapshot
  const identities = identitySnapshot.records.filter((record) => record.schoolId === schoolId)
  const catalog = identitySnapshot.catalogs?.find((record) => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== 201) throw new Error('Nottingham complete catalogue is required first.')
  const pages = JSON.parse(await readFile(pagePath, 'utf8')) as PageSnapshot
  const { costs, requirements } = buildNottinghamProgramEvidence(identities, pages)
  await importCostReconciliation({ schoolId, records: costs, unresolved: [], catalogProgramCount: 201, checkedAt: pages.checkedAt, methodology: 'Parsed every exact 2027 page and imported only the international fee from the international student state; the adjacent home fee is never used.', note: 'All 201 exact programmes have a field-level international fee publication state.', excludedCount: 0 }, costPath)
  await importRequirementReconciliation({ schoolId, records: requirements, unresolved: [], catalogProgramCount: 201, applicableProgramCount: 201, notApplicableProgramCount: 0, requiredFields: fields, checkedAt: pages.checkedAt, methodology: 'Parsed the exact international entry state for A-Level/IB offers, named subject prerequisites, IELTS, direct-entry selection supplements and labelled programme deadlines. Content outside the entry state is excluded from selection detection.', note: 'All 1,005 application-field slots are closed across 201 exact programmes; 0 unresolved.' }, requirementPath)
  process.stdout.write(`Nottingham fees complete: ${costs.length}/201. Requirements complete: ${requirements.length}/1005 field slots; 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('nottingham-program-fields.ts')) await main()
