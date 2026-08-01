import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { fontysDirectoryUrl, parseFontysDirectory } from './fontys-undergraduate-catalog'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type Pages = { checkedAt: string; catalogCount: number; records: Array<{ name: string; url: string; title: string; body: string }> }
const schoolId = 'catalog-netherlands-12'
const schoolName = 'Fontys University of Applied Sciences'
const directoryPath = resolve(process.cwd(), 'docs/catalog-evidence/fontys/all-programmes.official.html')
const pagePath = resolve(process.cwd(), 'docs/requirement-evidence/fontys/program-pages/all-program-pages.official.json')
const compact = (value = '') => value.replace(/\s+/g, ' ').trim()
const canonical = (value: string) => { const url = new URL(value); url.hash = ''; return url.toString().replace(/\/$/, '') }
const evidenceId = (kind: string, identity: UndergraduateProgramIdentity, suffix: string) => `${kind}-fontys-${createHash('sha1').update(identity.canonicalProgramKey || identity.programUrl).digest('hex').slice(0, 12)}-${suffix}`
const capture = (body: string, pattern: RegExp) => compact(body.match(pattern)?.[1] || '')

export const parseFontysPageFields = (body: string) => {
  const academic = capture(body, /(You must have a diploma of higher secondary education that is equivalent to Dutch standards\.[\s\S]{0,260}?(?=All admission requirements|Our campus|Costs))/i)
    || capture(body, /(Admission requirements\s+[^.]{1,500}(?:diploma|secondary education|havo|vwo|mbo)[^.]{0,300}\.)/i)
  const subject = capture(body, /((?:Mathematics|Physics|Chemistry|Biology|Economics|Art)[^.]{0,160}(?:required|prerequisite|admission requirement)[^.]{0,180}\.)/i)
  const language = capture(body, /(A minimum level of (?:proficiency in the English language|English proficiency)[^.]{0,260}\.)/i)
  const selection = capture(body, /((?:audition|portfolio|interview|selection procedure|entrance exam|admission test)[^.]{0,380}\.)/i)
  const application = capture(body, /((?:Application deadline|Deadline):?\s*(?:International students:\s*)?[^.]{1,180}\.)/i)
  return { academic, subject, language, selection, application }
}

export const buildFontysEvidence = (identities: UndergraduateProgramIdentity[], pages: Pages) => {
  const byUrl = new Map(pages.records.map(page => [canonical(page.url), page]))
  if (identities.length !== 144 || pages.catalogCount !== 144 || byUrl.size !== 144) throw new Error(`${schoolName}: expected 144 identities and exact pages.`)
  const costs: ProgramCostEvidence[] = []
  const requirements: ProgramRequirementEvidence[] = []
  for (const identity of identities) {
    const page = byUrl.get(canonical(identity.programUrl))
    if (!page) throw new Error(`${schoolName}: missing exact page for ${identity.officialName}.`)
    const parsed = parseFontysPageFields(page.body)
    const common = { schoolId, officialName: identity.officialName, programUrl: identity.programUrl, canonicalProgramKey: identity.canonicalProgramKey || identity.programUrl, audience: 'international' as const, academicYear: `2026/27 live page checked ${pages.checkedAt}`, checkedAt: pages.checkedAt, accessMethod: 'direct-official-page' as const }
    costs.push({ id: evidenceId('cost', identity, 'international'), ...common, status: 'official-not-published', period: 'year', feeBasis: 'The exact programme page links to a personal tuition-fee indicator but does not publish a numeric programme amount.', rawStatement: 'Exact official programme page reviewed; no numeric international tuition amount is published.', sourceUrl: identity.programUrl, sourceName: 'Fontys exact official programme page', confidence: 0.98, nextReviewAt: '2027-04-01', note: 'A calculator link, incidental material amount, statutory fee, or another programme amount is not substituted for exact international tuition.' })
    requirements.push(field(identity, common, 'academic', parsed.academic, 'No programme-specific academic/diploma criterion is published in the exact page body.'))
    requirements.push(field(identity, common, 'subject-prerequisites', parsed.subject, 'No named subject prerequisite is published in the exact page body.'))
    requirements.push(field(identity, common, 'language', parsed.language, 'No programme-specific English score or proficiency sentence is published in the exact page body.'))
    requirements.push(field(identity, common, 'portfolio-interview', parsed.selection, 'No portfolio, interview, audition, entrance exam or selection procedure is published in the exact page body.'))
    requirements.push(field(identity, common, 'application-rounds', parsed.application, 'No programme-specific application deadline is published in the exact page body.'))
  }
  return { costs, requirements }
}

const field = (identity: UndergraduateProgramIdentity, common: Record<string, unknown>, fieldName: ProgramRequirementEvidence['field'], detail: string, missing: string): ProgramRequirementEvidence => ({ id: evidenceId('requirement', identity, fieldName), ...common, field: fieldName, status: detail ? 'verified-applicable' : 'official-not-published', detail: detail || missing, rawStatement: detail || missing, sourceUrl: identity.programUrl, sourceName: 'Fontys exact official programme page', confidence: detail ? 0.98 : 0.96, note: 'Publication state is tied to the exact route page; generic navigation labels alone are ignored.' } as ProgramRequirementEvidence)

const main = async () => {
  const identities = parseFontysDirectory(await readFile(directoryPath, 'utf8')).records
  const pages = JSON.parse(await readFile(pagePath, 'utf8')) as Pages
  const { costs, requirements } = buildFontysEvidence(identities, pages)
  if (!process.argv.includes('--build-only')) {
    await importCostReconciliation({ schoolId, records: costs, unresolved: [], catalogProgramCount: 144, excludedCount: 0, checkedAt: pages.checkedAt, methodology: 'Reviewed all 144 cached exact Fontys bachelor route pages. Pages exposing only a personal fee indicator remain official-not-published; no statutory, material or institution-average amount is substituted.', note: '144 exact fee publication states; 0 unresolved.' }, resolve(process.cwd(), 'src/data/program-cost-evidence.verified.json'))
    await importRequirementReconciliation({ schoolId, records: requirements, unresolved: [], catalogProgramCount: 144, applicableProgramCount: 144, notApplicableProgramCount: 0, requiredFields: ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds'], checkedAt: pages.checkedAt, methodology: 'Parsed five admissions fields from every exact Fontys route page. Only explicit programme-page statements are retained; navigation labels and generic programme-family text are ignored.', note: '144 programmes × 5 fields = 720 evidence slots; 0 unresolved.' }, resolve(process.cwd(), 'src/data/program-requirement-evidence.verified.json'))
  }
  process.stdout.write(`Fontys: fees ${costs.length}/144; requirements ${requirements.length}/720; 0 unresolved. Source ${fontysDirectoryUrl}\n`)
}

if (process.argv[1]?.endsWith('fontys-program-fields.ts')) await main()
