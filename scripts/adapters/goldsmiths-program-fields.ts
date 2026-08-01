import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type PageRecord = { name: string; url: string; title: string; body: string }
type PageSnapshot = { checkedAt: string; catalogCount: number; records: PageRecord[] }
const schoolId = 'catalog-united-kingdom-37'
const schoolName = 'Goldsmiths University of London'
const identityPath = resolve(process.cwd(), 'src/data/program-identities.verified.json')
const pagePath = resolve(process.cwd(), 'docs/requirement-evidence/goldsmiths/program-pages/all-program-pages.official.json')
const costPath = resolve(process.cwd(), 'src/data/program-cost-evidence.verified.json')
const requirementPath = resolve(process.cwd(), 'src/data/program-requirement-evidence.verified.json')
const fields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']
const canonical = (value: string) => { const url = new URL(value); url.hash = ''; return url.toString().replace(/\/$/, '') }
const compact = (value: string) => value.replace(/\s+/g, ' ').trim()
const capture = (body: string, pattern: RegExp) => compact(body.match(pattern)?.[1] || '')
const evidenceId = (kind: string, identity: UndergraduateProgramIdentity, suffix: string) => `${kind}-goldsmiths-${createHash('sha1').update(identity.canonicalProgramKey || identity.programUrl).digest('hex').slice(0, 12)}-${suffix}`

export const parseGoldsmithsPageFields = (page: PageRecord) => {
  const body = compact(page.body)
  const fee = capture(body, /International\s*-\s*full-time:\s*£([\d,]+)/i)
  const entryStart = body.lastIndexOf('Entry requirements We accept the following qualifications:') >= 0 ? body.lastIndexOf('Entry requirements We accept the following qualifications:') : body.lastIndexOf('Entry requirements')
  const entryEnd = body.indexOf('Fees and funding Annual tuition fees', entryStart + 20)
  const entry = entryStart < 0 ? '' : body.slice(entryStart, entryEnd < 0 ? undefined : entryEnd)
  const aLevel = capture(entry, /A-level:\s*([^\s]+(?:\s*(?:including|with)[\s\S]{0,140})?)(?=\s+BTEC:|\s+International Baccalaureate:|\s+IB:)/i)
  const ib = capture(entry, /(?:International Baccalaureate|IB):\s*([\s\S]*?)(?=Access:|Scottish qualifications:|European Baccalaureate:|Additional requirements|Alternative qualifications)/i)
  const subjects = capture(entry, /(Additional requirements\s+[\s\S]*?)(?=Selection process|Alternative qualifications|International qualifications|If English)/i)
  const english = capture(entry, /(IELTS score[\s\S]{0,180}?to study this programme\.)/i)
  const selection = [capture(entry, /(Selection process\s+[\s\S]*?)(?=Alternative qualifications|International qualifications|If English)/i), capture(entry, /((?:After|Once) you have submitted an application,[\s\S]*?(?:interview|audition)[\s\S]{0,900})/i)].filter(Boolean).join(' ')
  const deadline = capture(body, /((?:application deadline|closing date)\s*(?:is|:)?\s*(?:15 October|\d{1,2} [A-Z][a-z]+(?: \d{4})?))/i)
  return { body, fee: fee ? Number(fee.replace(/,/g, '')) : undefined, entry, aLevel, ib, subjects, english, selection, deadline }
}

export const buildGoldsmithsEvidence = (identities: UndergraduateProgramIdentity[], snapshot: PageSnapshot) => {
  const pages = new Map(snapshot.records.map((page) => [canonical(page.url), page]))
  if (identities.length !== 71 || pages.size !== 71 || snapshot.catalogCount !== 71) throw new Error(`${schoolName}: expected 71 exact pages and identities.`)
  const costs: ProgramCostEvidence[] = []
  const requirements: ProgramRequirementEvidence[] = []
  for (const identity of identities) {
    const page = pages.get(canonical(identity.programUrl)); if (!page) throw new Error(`${schoolName}: missing ${identity.programUrl}`)
    const parsed = parseGoldsmithsPageFields(page)
    const common = { schoolId, officialName: identity.officialName, programUrl: canonical(identity.programUrl), canonicalProgramKey: identity.canonicalProgramKey || canonical(identity.programUrl), audience: 'international' as const, academicYear: '2026-2027', checkedAt: snapshot.checkedAt, accessMethod: 'direct-official-page' as const }
    costs.push({ id: evidenceId('cost', identity, 'international-full-time'), ...common, status: parsed.fee ? 'verified-fixed' : 'official-not-published', currency: parsed.fee ? 'GBP' : undefined, min: parsed.fee, max: parsed.fee, period: 'year', standardStudyLoad: 'International full-time undergraduate', feeBasis: parsed.fee ? 'Exact programme page international full-time annual tuition for 2026/27.' : 'Exact programme page reviewed; no numeric international full-time tuition amount published.', rawStatement: parsed.fee ? `International - full-time: £${parsed.fee.toLocaleString()}.` : 'No numeric international full-time fee published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official programme page`, confidence: parsed.fee ? 0.99 : 0.97, nextReviewAt: '2027-02-01', note: 'Home and part-time fees are excluded from the international full-time field.' })
    const academic = [parsed.aLevel && `A-Level: ${parsed.aLevel}`, parsed.ib && `IB: ${parsed.ib}`].filter(Boolean).join(' ')
    requirements.push({ id: evidenceId('requirement', identity, 'academic'), ...common, curriculum: '2026/27 entry', field: 'academic', status: academic ? 'verified-applicable' : 'official-not-published', detail: academic || 'The exact entry section does not publish a standard A-Level/IB offer.', rawStatement: academic || 'Exact entry section reviewed; no standard A-Level/IB offer published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official programme page`, confidence: academic ? 0.99 : 0.97, note: 'Only the exact programme offer is retained; alternative qualifications remain available on the official page.' })
    requirements.push({ id: evidenceId('requirement', identity, 'subjects'), ...common, field: 'subject-prerequisites', status: parsed.subjects ? 'verified-applicable' : 'official-not-published', detail: parsed.subjects || 'No named subject/additional academic prerequisite is published in the exact entry section.', rawStatement: parsed.subjects || 'Exact entry section reviewed; no named subject prerequisite published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official programme page`, confidence: parsed.subjects ? 0.98 : 0.96, note: 'Only the labelled Additional requirements block is retained; course modules are excluded.' })
    requirements.push({ id: evidenceId('requirement', identity, 'language'), ...common, field: 'language', status: parsed.english ? 'verified-applicable' : 'official-not-published', detail: parsed.english || 'The exact programme page does not publish a numeric IELTS requirement.', rawStatement: parsed.english || 'Exact international qualification section reviewed; no numeric IELTS score published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official programme page`, confidence: parsed.english ? 0.99 : 0.96, note: 'No general Goldsmiths score is copied into a programme without an exact-page statement.' })
    requirements.push({ id: evidenceId('requirement', identity, 'selection'), ...common, field: 'portfolio-interview', status: parsed.selection ? 'verified-applicable' : 'official-not-published', detail: parsed.selection || 'No direct-entry portfolio, audition or interview requirement is published in the exact entry section.', rawStatement: parsed.selection || 'Exact entry section reviewed; no direct-entry selection supplement published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official programme page`, confidence: parsed.selection ? 0.98 : 0.96, note: 'Coursework portfolios, careers interviews and internal progression auditions are excluded unless the text explicitly applies after an external application.' })
    requirements.push({ id: evidenceId('requirement', identity, 'rounds'), ...common, field: 'application-rounds', status: parsed.deadline ? 'verified-applicable' : 'official-not-published', detail: parsed.deadline || 'The exact programme page does not publish a labelled programme-specific application deadline.', rawStatement: parsed.deadline || 'Exact programme page reviewed; no labelled programme-specific deadline published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official programme page`, confidence: parsed.deadline ? 0.99 : 0.97, note: 'Clearing availability is volatile and is not converted into a permanent application round.' })
  }
  return { costs, requirements }
}

const main = async () => {
  const identitySnapshot = JSON.parse(await readFile(identityPath, 'utf8')) as IdentitySnapshot
  const identities = identitySnapshot.records.filter((record) => record.schoolId === schoolId)
  const catalog = identitySnapshot.catalogs?.find((record) => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== 71) throw new Error('Goldsmiths complete catalogue is required first.')
  const pages = JSON.parse(await readFile(pagePath, 'utf8')) as PageSnapshot
  const { costs, requirements } = buildGoldsmithsEvidence(identities, pages)
  await importCostReconciliation({ schoolId, records: costs, unresolved: [], catalogProgramCount: 71, checkedAt: pages.checkedAt, methodology: 'Parsed all exact pages for the labelled International full-time fee, never the adjacent Home fee.', note: 'All 71 programmes have a fee publication state.', excludedCount: 0 }, costPath)
  await importRequirementReconciliation({ schoolId, records: requirements, unresolved: [], catalogProgramCount: 71, applicableProgramCount: 71, notApplicableProgramCount: 0, requiredFields: fields, checkedAt: pages.checkedAt, methodology: 'Parsed each exact entry section for A-Level/IB, labelled additional requirements, IELTS, external-applicant selection and programme-specific deadlines.', note: 'All 355 application-field slots are closed; 0 unresolved.' }, requirementPath)
  process.stdout.write(`Goldsmiths fees complete: ${costs.length}/71. Requirements complete: ${requirements.length}/355 field slots; 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('goldsmiths-program-fields.ts')) await main()
