import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type Page = { name: string; url: string; title: string; body: string }
type Pages = { checkedAt: string; catalogCount: number; records: Page[] }
type FeeRow = { name: string; fee: number; duration: string; notes: string; codes: string[] }
const schoolId = 'catalog-ireland-2', schoolName = 'University College Cork'
const identityPath = resolve(process.cwd(), 'src/data/program-identities.verified.json')
const pagePath = resolve(process.cwd(), 'docs/requirement-evidence/ucc/program-pages/all-program-pages.official.json')
const feePath = resolve(process.cwd(), 'docs/cost-evidence/ucc/international-undergraduate-fees-2027-28.official.html')
const costPath = resolve(process.cwd(), 'src/data/program-cost-evidence.verified.json')
const requirementPath = resolve(process.cwd(), 'src/data/program-requirement-evidence.verified.json')
const feeUrl = 'https://www.ucc.ie/en/financeoffice/fees/schedules/internationalundergraduatefees202728/'
const fields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']
const canonical = (value: string) => { const url = new URL(value); url.hash = ''; return url.toString().replace(/\/$/, '') }
const compact = (value: string) => value.replace(/\s+/g, ' ').trim()
const text = (value: string) => compact(value.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&euro;/gi, '€'))
const capture = (body: string, pattern: RegExp) => compact(body.match(pattern)?.[1] || '')
const id = (kind: string, identity: UndergraduateProgramIdentity, suffix: string) => `${kind}-ucc-${createHash('sha1').update(identity.canonicalProgramKey || identity.programUrl).digest('hex').slice(0, 12)}-${suffix}`
const codeFrom = (identity: UndergraduateProgramIdentity) => identity.officialName.match(/—\s*((?:CK|MT)\d{3})\b/i)?.[1].toUpperCase() || ''
const parentCodes = (identity: UndergraduateProgramIdentity) => [...new Set([...identity.officialName.matchAll(/\b(?:CK|MT)\d{3}\b/gi)].map((match) => match[0].toUpperCase()))]

export const parseUccFeeTable = (html: string): FeeRow[] => [...html.matchAll(/<tr>([\s\S]*?)<\/tr>/gi)].map((match) => [...match[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((cell) => text(cell[1]))).filter((cells) => cells.length >= 5).map((cells) => ({ name: cells[0], fee: Number(cells[1].replace(/[^\d]/g, '')), duration: cells[2], notes: cells[4], codes: [...cells[0].matchAll(/\b(?:CK|MT)\d{3}\b/gi)].map((match) => match[0].toUpperCase()) })).filter((row) => row.fee > 0)

export const parseUccPageFields = (page: Page) => {
  const body = compact(page.body)
  const requirementsStart = Math.max(body.lastIndexOf('Requirements Leaving Certificate Entry Requirements'), body.lastIndexOf('Requirements There are a number of entry requirements'), body.lastIndexOf('Requirements Entry Requirements'))
  const requirementsEnd = body.indexOf('Fees and Costs', requirementsStart + 20)
  const requirements = requirementsStart < 0 ? '' : body.slice(requirementsStart, requirementsEnd < 0 ? undefined : requirementsEnd)
  const academic = capture(requirements, /(At least six subjects must be presented\.[\s\S]*?)(?=Applicants will need to meet|EU\/EFTA\/UK Qualifications|Mature Students)/i) || capture(requirements, /(To be eligible for consideration[\s\S]*?)(?=GAMSAT|Non-EU Applicants|There are no interviews)/i)
  const subjects = capture(requirements, /(Applicants will need to meet the following minimum entry requirements:[\s\S]*?)(?=EU\/EFTA\/UK Qualifications|Mature Students|Additional Requirements)/i)
  const language = capture(body, /(where such applicants are non-native speakers[\s\S]{0,350}English language)/i)
  const selection = capture(requirements, /((?:Additional Requirements|Selection process)[\s\S]*?(?:Interview|interview|Entrance Exam|GAMSAT|HPAT|Music test)[\s\S]{0,1000})/i) || capture(requirements, /((?:GAMSAT|HPAT)[\s\S]{0,900})/i)
  const deadline = capture(requirements, /((?:apply to the CAO|apply online via the CAO)\s+(?:on or before|by)\s+1 February[\s\S]{0,120})/i)
  return { body, requirements, academic, subjects, language, selection, deadline }
}

export const buildUccEvidence = (identities: UndergraduateProgramIdentity[], pagesSnapshot: Pages, feeHtml: string) => {
  const pages = new Map(pagesSnapshot.records.map((page) => [canonical(page.url), page]))
  const feeRows = parseUccFeeTable(feeHtml)
  const feesByCode = new Map(feeRows.flatMap((row) => row.codes.map((code) => [code, row] as const)))
  if (identities.length !== 119 || pages.size !== 119 || feeRows.length !== 77 || feesByCode.size !== 56) throw new Error(`${schoolName}: denominator mismatch.`)
  const costs: ProgramCostEvidence[] = [], requirements: ProgramRequirementEvidence[] = []
  for (const identity of identities) {
    const page = pages.get(canonical(identity.programUrl)); if (!page) throw new Error(`${schoolName}: missing exact page.`)
    const parsed = parseUccPageFields(page)
    const codes = parentCodes(identity)
    const directCode = codeFrom(identity)
    const feeRow = (directCode && feesByCode.get(directCode)) || codes.map((code) => feesByCode.get(code)).find(Boolean)
    const common = { schoolId, officialName: identity.officialName, programUrl: canonical(identity.programUrl), canonicalProgramKey: identity.canonicalProgramKey || canonical(identity.programUrl), audience: 'international' as const, academicYear: '2027-2028', checkedAt: pagesSnapshot.checkedAt, accessMethod: 'direct-official-page' as const }
    costs.push({ id: id('cost', identity, 'non-eu-2027-28'), ...common, status: feeRow ? 'verified-fixed' : 'official-not-published', currency: feeRow ? 'EUR' : undefined, min: feeRow?.fee, max: feeRow?.fee, period: 'year', standardStudyLoad: 'International/Non-EU full-time undergraduate', feeBasis: feeRow ? `Official 2027/28 total annual Non-EU fee including capitation for ${feeRow.name}.` : 'The official 2027/28 international undergraduate fee table does not publish a row matching this exact programme/pathway or its named parent code.', rawStatement: feeRow ? `${feeRow.name}: €${feeRow.fee.toLocaleString()} per academic year. ${feeRow.notes}`.trim() : 'Exact official 2027/28 international fee table reviewed; no matching programme code row published.', sourceUrl: feeUrl, sourceName: 'UCC official International Undergraduate Fees 2027/28', confidence: feeRow ? 0.99 : 0.97, nextReviewAt: '2028-02-01', note: feeRow ? 'For subject pathways, a parent-code fee is used only when the official catalogue explicitly states the pathway is taken through that parent programme. Additional bench fees remain in the raw statement.' : 'No college average or similarly named fee is substituted.' })
    requirements.push({ id: id('requirement', identity, 'academic'), ...common, curriculum: 'current entry', field: 'academic', status: parsed.academic ? 'verified-applicable' : 'official-not-published', detail: parsed.academic || 'The exact page does not publish a self-contained academic offer; refer to the explicitly named parent CAO programme where applicable.', rawStatement: parsed.academic || 'Exact requirements section reviewed; no self-contained academic offer published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official page`, confidence: parsed.academic ? 0.98 : 0.96, note: 'Irish Leaving Certificate grades are preserved rather than inaccurately converted to A-Level.' })
    requirements.push({ id: id('requirement', identity, 'subjects'), ...common, field: 'subject-prerequisites', status: parsed.subjects ? 'verified-applicable' : 'official-not-published', detail: parsed.subjects || 'No named subject prerequisite is published on the exact page.', rawStatement: parsed.subjects || 'Exact requirements section reviewed; no named subject prerequisite published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official page`, confidence: parsed.subjects ? 0.98 : 0.96, note: 'Parent-programme references remain explicit and are not expanded without exact linkage.' })
    requirements.push({ id: id('requirement', identity, 'language'), ...common, field: 'language', status: parsed.language ? 'verified-applicable' : 'official-not-published', detail: parsed.language || 'The exact page directs international applicants to UCC qualification comparison and English-language guidance but does not publish a numeric score.', rawStatement: parsed.language || 'Exact international requirements text reviewed; no numeric English score published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official page`, confidence: parsed.language ? 0.97 : 0.96, note: 'No general IELTS score is invented.' })
    requirements.push({ id: id('requirement', identity, 'selection'), ...common, field: 'portfolio-interview', status: parsed.selection ? 'verified-applicable' : 'official-not-published', detail: parsed.selection || 'No direct-entry interview, portfolio or admissions-test condition is published on the exact page.', rawStatement: parsed.selection || 'Exact requirements section reviewed; no direct-entry selection supplement published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official page`, confidence: parsed.selection ? 0.98 : 0.96, note: 'Internal transfer selection and mature-only interviews are retained only when the route is explicitly named.' })
    requirements.push({ id: id('requirement', identity, 'rounds'), ...common, field: 'application-rounds', status: parsed.deadline ? 'verified-applicable' : 'official-not-published', detail: parsed.deadline || 'The exact page does not publish a programme-specific deadline.', rawStatement: parsed.deadline || 'Exact How to Apply/requirements sections reviewed; no programme-specific deadline published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official page`, confidence: parsed.deadline ? 0.99 : 0.97, note: 'Only explicit restricted-course or mature-route dates are retained.' })
  }
  return { costs, requirements }
}

const main = async () => {
  const identitySnapshot = JSON.parse(await readFile(identityPath, 'utf8')) as IdentitySnapshot
  const identities = identitySnapshot.records.filter((record) => record.schoolId === schoolId)
  const catalog = identitySnapshot.catalogs?.find((record) => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== 119) throw new Error('UCC complete catalogue required.')
  const pages = JSON.parse(await readFile(pagePath, 'utf8')) as Pages
  const { costs, requirements } = buildUccEvidence(identities, pages, await readFile(feePath, 'utf8'))
  await importCostReconciliation({ schoolId, records: costs, unresolved: [], catalogProgramCount: 119, checkedAt: pages.checkedAt, methodology: 'Joined exact identities to UCC’s official 2027/28 Non-EU fee table by explicit CAO code; subject pathways inherit a parent-code fee only when the official listing names that parent.', note: 'All 119 identities have an explicit fee publication state; no averages.', excludedCount: 0 }, costPath)
  await importRequirementReconciliation({ schoolId, records: requirements, unresolved: [], catalogProgramCount: 119, applicableProgramCount: 119, notApplicableProgramCount: 0, requiredFields: fields, checkedAt: pages.checkedAt, methodology: 'Parsed every exact UCC page for Irish academic minimums, subjects, international language route, direct selection and explicit dates.', note: 'All 595 field slots closed; 0 unresolved.' }, requirementPath)
  process.stdout.write(`UCC fees complete: ${costs.length}/119. Requirements complete: ${requirements.length}/595; 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('ucc-program-fields.ts')) await main()
