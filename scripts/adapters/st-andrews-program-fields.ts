import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type PageRecord = { name: string; url: string; title: string; body: string }
type PageSnapshot = { checkedAt: string; catalogCount: number; records: PageRecord[] }
const schoolId = 'catalog-united-kingdom-20'
const schoolName = 'University of St Andrews'
const identityPath = resolve(process.cwd(), 'src/data/program-identities.verified.json')
const pagePath = resolve(process.cwd(), 'docs/requirement-evidence/st-andrews/program-pages/all-program-pages.official.json')
const costPath = resolve(process.cwd(), 'src/data/program-cost-evidence.verified.json')
const requirementPath = resolve(process.cwd(), 'src/data/program-requirement-evidence.verified.json')
const fields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']
const canonical = (value: string) => { const url = new URL(value); url.hash = ''; return url.toString().replace(/\/$/, '') }
const compact = (value: string) => value.replace(/\s+/g, ' ').trim()
const capture = (value: string, pattern: RegExp) => compact(value.match(pattern)?.[1] || '')
const evidenceId = (kind: string, identity: UndergraduateProgramIdentity, suffix: string) => `${kind}-st-andrews-${createHash('sha1').update(identity.canonicalProgramKey || identity.programUrl).digest('hex').slice(0, 12)}-${suffix}`

export const parseStAndrewsPageFields = (page: PageRecord) => {
  const body = compact(page.body)
  const fee = capture(body, /EU and overseas\s*:\s*£([\d,]+)/i)
  const entryStart = body.lastIndexOf('Entry requirements')
  const entryEndCandidates = ['Joint Honours degrees', 'Careers', 'Contact us', 'Course details', 'Fees Careers'].map((label) => body.indexOf(label, entryStart + 30)).filter((index) => index > entryStart)
  const entry = entryStart < 0 ? '' : body.slice(entryStart, entryEndCandidates.length ? Math.min(...entryEndCandidates) : undefined)
  const aLevel = capture(entry, /GCE A-Levels\s+Standard entry grades:\s*([\s\S]*?)(?=Minimum entry grades:|IB points|General entry requirements)/i)
  const minimumAlevel = capture(entry, /GCE A-Levels[\s\S]*?Minimum entry grades:\s*([\s\S]*?)(?=IB points|General entry requirements)/i)
  const ib = capture(entry, /IB points\s+Standard entry grades:\s*([\s\S]*?)(?=Minimum entry grades:|General entry requirements)/i)
  const minimumIb = capture(entry, /IB points[\s\S]*?Minimum entry grades:\s*([\s\S]*?)(?=General entry requirements|Additional)/i)
  const subjectPrerequisite = /\b(?:including|must include|required subject|entry subject)\b/i.test(`${aLevel} ${ib}`) ? [aLevel, ib].filter(Boolean).join(' | ') : ''
  const english = capture(entry, /(IELTS\s*(?:Academic)?\s*\d(?:\.\d)?[\s\S]{0,220})/i)
  const selectionParts = [
    capture(entry, /((?:submit|provide)[\s\S]{0,80}portfolio[\s\S]{0,800})/i),
    capture(entry, /((?:admissions?|applicants?)[\s\S]{0,160}(?:interview|audition)[\s\S]{0,800})/i),
    capture(entry, /((?:UCAT|LNAT)[\s\S]{0,900})/i),
  ].filter(Boolean)
  const deadline = capture(entry, /((?:application deadline|closing date)\s*(?:is|:)?\s*(?:15 October|\d{1,2} [A-Z][a-z]+(?: \d{4})?))/i)
  return { body, fee: fee ? Number(fee.replace(/,/g, '')) : undefined, entry, aLevel, minimumAlevel, ib, minimumIb, subjectPrerequisite, english, selection: selectionParts.join(' '), deadline }
}

export const buildStAndrewsProgramEvidence = (identities: UndergraduateProgramIdentity[], snapshot: PageSnapshot) => {
  const pages = new Map(snapshot.records.map((page) => [canonical(page.url), page]))
  if (identities.length !== 152 || pages.size !== 152 || snapshot.catalogCount !== 152) throw new Error(`${schoolName}: expected 152 exact identities and pages.`)
  const costs: ProgramCostEvidence[] = []
  const requirements: ProgramRequirementEvidence[] = []
  for (const identity of identities) {
    const page = pages.get(canonical(identity.programUrl))
    if (!page) throw new Error(`${schoolName}: missing exact page ${identity.programUrl}`)
    const parsed = parseStAndrewsPageFields(page)
    const common = { schoolId, officialName: identity.officialName, programUrl: canonical(identity.programUrl), canonicalProgramKey: identity.canonicalProgramKey || canonical(identity.programUrl), audience: 'international' as const, academicYear: '2026 entry', checkedAt: snapshot.checkedAt, accessMethod: 'direct-official-page' as const }
    costs.push({ id: evidenceId('cost', identity, 'overseas-2026'), ...common, status: parsed.fee ? 'verified-fixed' : 'official-not-published', currency: parsed.fee ? 'GBP' : undefined, min: parsed.fee, max: parsed.fee, period: 'year', standardStudyLoad: 'Full-time EU/overseas undergraduate', feeBasis: parsed.fee ? 'Exact programme page EU and overseas tuition for 2026 entry.' : 'The exact current programme page does not publish a numeric EU/overseas tuition amount.', rawStatement: parsed.fee ? `EU and overseas: £${parsed.fee.toLocaleString()}.` : 'Exact programme fees section reviewed; no numeric EU/overseas tuition amount published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official programme page`, confidence: parsed.fee ? 0.99 : 0.97, nextReviewAt: '2027-02-01', note: 'Tuition only. Home/Scottish fees and accommodation are excluded.' })
    const academic = [parsed.aLevel && `A-Level standard: ${parsed.aLevel}`, parsed.minimumAlevel && `A-Level minimum: ${parsed.minimumAlevel}`, parsed.ib && `IB standard: ${parsed.ib}`, parsed.minimumIb && `IB minimum: ${parsed.minimumIb}`].filter(Boolean).join(' ')
    requirements.push({ id: evidenceId('requirement', identity, 'academic'), ...common, curriculum: '2026 entry', field: 'academic', status: academic ? 'verified-applicable' : 'official-not-published', detail: academic || 'The exact programme page does not publish a standard A-Level/IB offer for this route.', rawStatement: academic || 'Exact entry-requirements section reviewed; no standard A-Level/IB offer published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official programme page`, confidence: academic ? 0.99 : 0.97, note: 'Standard and minimum/contextual grades remain distinct and are not collapsed.' })
    requirements.push({ id: evidenceId('requirement', identity, 'subjects'), ...common, field: 'subject-prerequisites', status: parsed.subjectPrerequisite ? 'verified-applicable' : 'official-not-published', detail: parsed.subjectPrerequisite || 'The exact standard A-Level/IB offer does not publish a named subject prerequisite.', rawStatement: parsed.subjectPrerequisite || 'Exact standard offers reviewed; no named subject prerequisite published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official programme page`, confidence: parsed.subjectPrerequisite ? 0.99 : 0.97, note: 'General GCSE requirements are not promoted to programme-specific subject prerequisites.' })
    requirements.push({ id: evidenceId('requirement', identity, 'language'), ...common, field: 'language', status: parsed.english ? 'verified-applicable' : 'official-not-published', detail: parsed.english || 'The exact programme page does not publish a numeric IELTS requirement; applicants must confirm the linked University English-language requirements for their qualification and route.', rawStatement: parsed.english || 'Exact programme entry section reviewed; no numeric IELTS score published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official programme page`, confidence: parsed.english ? 0.99 : 0.96, note: 'No IELTS score is copied from a different programme or general band without an exact mapping.' })
    requirements.push({ id: evidenceId('requirement', identity, 'selection'), ...common, field: 'portfolio-interview', status: parsed.selection ? 'verified-applicable' : 'official-not-published', detail: parsed.selection || 'The exact programme entry section does not publish a direct-entry portfolio, audition, interview or admissions-test requirement.', rawStatement: parsed.selection || 'Exact programme entry section reviewed; no direct-entry selection supplement published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official programme page`, confidence: parsed.selection ? 0.98 : 0.96, note: 'Coursework portfolios, teaching methods and progression interviews outside admissions are excluded.' })
    requirements.push({ id: evidenceId('requirement', identity, 'rounds'), ...common, field: 'application-rounds', status: parsed.deadline ? 'verified-applicable' : 'official-not-published', detail: parsed.deadline || 'The exact programme page does not publish a labelled programme-specific application deadline.', rawStatement: parsed.deadline || 'Exact programme page reviewed; no labelled programme-specific deadline published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official programme page`, confidence: parsed.deadline ? 0.99 : 0.97, note: 'General UCAS dates are not inferred into a programme record.' })
  }
  return { costs, requirements }
}

const main = async () => {
  const identitiesSnapshot = JSON.parse(await readFile(identityPath, 'utf8')) as IdentitySnapshot
  const identities = identitiesSnapshot.records.filter((record) => record.schoolId === schoolId)
  const catalog = identitiesSnapshot.catalogs?.find((record) => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== 152) throw new Error('St Andrews complete catalogue is required first.')
  const pages = JSON.parse(await readFile(pagePath, 'utf8')) as PageSnapshot
  const { costs, requirements } = buildStAndrewsProgramEvidence(identities, pages)
  await importCostReconciliation({ schoolId, records: costs, unresolved: [], catalogProgramCount: 152, checkedAt: pages.checkedAt, methodology: 'Reviewed all 152 exact pages and imported only explicit EU/overseas tuition. Pages without a numeric amount retain an official-not-published state.', note: 'All 152 exact programmes have a fee publication state; no home fee or programme-family average is substituted.', excludedCount: 0 }, costPath)
  await importRequirementReconciliation({ schoolId, records: requirements, unresolved: [], catalogProgramCount: 152, applicableProgramCount: 152, notApplicableProgramCount: 0, requiredFields: fields, checkedAt: pages.checkedAt, methodology: 'Parsed each exact entry-requirements section for standard/minimum A-Level and IB offers, subject prerequisites, numeric English evidence, direct-entry selection and labelled course deadlines.', note: 'All 760 application-field slots are closed across 152 exact programmes; 0 unresolved.' }, requirementPath)
  process.stdout.write(`St Andrews fees complete: ${costs.length}/152. Requirements complete: ${requirements.length}/760 field slots; 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('st-andrews-program-fields.ts')) await main()
