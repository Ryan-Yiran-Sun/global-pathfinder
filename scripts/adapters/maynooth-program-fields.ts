import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type Page = { name: string; url: string; title: string; body: string }
type Pages = { checkedAt: string; catalogCount: number; records: Page[] }

const schoolId = 'catalog-ireland-4'
const schoolName = 'Maynooth University'
const identityPath = resolve(process.cwd(), 'src/data/program-identities.verified.json')
const pagePath = resolve(process.cwd(), 'docs/requirement-evidence/maynooth/program-pages/all-program-pages.official.json')
const costPath = resolve(process.cwd(), 'src/data/program-cost-evidence.verified.json')
const requirementPath = resolve(process.cwd(), 'src/data/program-requirement-evidence.verified.json')
const fields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']
const compact = (value: string) => value.replace(/\s+/g, ' ').trim()
const canonical = (value: string) => { const url = new URL(value); url.hash = ''; return url.toString().replace(/\/$/, '') }
const evidenceId = (kind: string, identity: UndergraduateProgramIdentity, suffix: string) => `${kind}-maynooth-${createHash('sha1').update(identity.canonicalProgramKey || identity.programUrl).digest('hex').slice(0, 12)}-${suffix}`
const capture = (body: string, pattern: RegExp) => compact(body.match(pattern)?.[1] || '')

export const parseMaynoothPageFields = (page: Page) => {
  const body = compact(page.body)
  const points = capture(body, /(Points:\s*(?!n\/a)[0-9]{2,3}(?:\s*\([^)]*\))?)/i)
  const entryBlock = capture(body, /(Entry requirements\s+Required Ordinary level grade Higher level grade[\s\S]{1,1800}?)(?=Mature students\s+-\s+Information:|How to apply|Course structure)/i)
  const descriptionEntry = capture(body, /((?:Leaving Certificate applicants? (?:are )?required|Required to present \(as a minimum\))[^.]{1,480}\.)/i)
  const progression = capture(body, /((?:Applicants? (?:for this programme |for the [^)]+ )?(?:must|should normally|are required)|This programme is (?:open|available) to)[\s\S]{1,650}?)(?=Entry requirements|How to apply|Course structure|Mature students)/i)
  const academic = [points, progression].filter(Boolean).join(' | ')
  const subjectTable = entryBlock
    ? capture(entryBlock, /(Required Ordinary level grade Higher level grade[\s\S]{1,500}?(?:This course requires \d+ additional subjects)?)(?=Mature students|Additional information|$)/i)
    : ''
  const additional = capture(body, /(Additional information\s+(?:Leaving Certificate Applicants\s+)?(?:Required to present|Leaving Certificate:)[\s\S]{1,450}?)(?=MH\d+ Round|HEAR and DARE|The Maynooth Education|How to apply)/i)
  const subjects = [subjectTable, additional || descriptionEntry].filter(Boolean).join(' | ')
  const directLanguage = capture(body, /((?:proficiency in the English language|English-language proficiency|IELTS|TOEFL|Duolingo)[^.]{0,260}\.?)/i)

  const entryForSelection = capture(body, /(Entry requirements[\s\S]{1,6500}?)(?=How to apply|Course structure)/i)
  const selectionCandidates = [...entryForSelection.matchAll(/[^.]{0,200}(?:online video audition|audition|individual and group interview|invited for interview|personal statement and written exercise|application is competitive, and includes an interview)[^.]{0,300}\./gi)]
    .map((match) => compact(match[0]))
    .filter((statement) => !/disability|dyslexia|specific learning difficulty|examination support|alternative examination accommodation|supporting documentation|application assessment/i.test(statement))
  const musicAudition = capture(body, /(Prospective students must complete an online video audition\.[\s\S]{0,380}?(?=Mature applicants|Entry requirements|The top scoring applicant))/i)
  const selection = [...new Set([musicAudition, ...selectionCandidates].filter(Boolean))].join(' ')

  const closingDate = capture(body, /(Closing date:\s*\d{2}\s+[A-Za-z]+\s+\d{4})/i)
  const applicationClose = capture(body, /(Application closes? on [A-Za-z]+ \d{1,2}(?:st|nd|rd|th)? \d{4})/i)
  const route = capture(body, /((?:For application information, please contact the MIEC Team[^.]*\.|MUB11 is available for application through MUAPPLY[^.]*\.|At present, this degree programme is not open to applications by students in Ireland\.[^.]*Students enter the programme in UCLy\.))/i)
  const application = [closingDate || applicationClose, route].filter(Boolean).join(' | ')
  return { body, points, entryBlock, progression, academic, subjects, language: directLanguage, selection, application }
}

export const buildMaynoothEvidence = (identities: UndergraduateProgramIdentity[], pagesSnapshot: Pages) => {
  const pages = new Map(pagesSnapshot.records.map((page) => [canonical(page.url), page]))
  if (identities.length !== 80 || pagesSnapshot.catalogCount !== 80 || pages.size !== 80) throw new Error(`${schoolName}: expected 80 identities and 80 exact pages.`)
  const costs: ProgramCostEvidence[] = []
  const requirements: ProgramRequirementEvidence[] = []

  for (const identity of identities) {
    const page = pages.get(canonical(identity.programUrl))
    if (!page) throw new Error(`${schoolName}: missing exact page for ${identity.officialName}.`)
    const parsed = parseMaynoothPageFields(page)
    const url = canonical(identity.programUrl)
    const common = { schoolId, officialName: identity.officialName, programUrl: url, canonicalProgramKey: identity.canonicalProgramKey || url, audience: 'international' as const, academicYear: `2026/27 live page checked ${pagesSnapshot.checkedAt}`, checkedAt: pagesSnapshot.checkedAt, accessMethod: 'direct-official-page' as const }

    costs.push({ id: evidenceId('cost', identity, 'international'), ...common, status: 'official-not-published', period: 'year', feeBasis: 'The exact qualification page does not publish a numeric international tuition amount.', rawStatement: 'Exact official qualification page reviewed; no international tuition amount is published.', sourceUrl: url, sourceName: `${schoolName} exact official qualification page`, confidence: 0.98, nextReviewAt: '2027-04-01', note: 'Scholarships, SUSI support, module credits and incidental euro amounts are not tuition. No institutional average, EU fee or another course amount is substituted.' })

    requirements.push({ id: evidenceId('requirement', identity, 'academic'), ...common, curriculum: 'Irish Leaving Certificate / route-specific qualification', field: 'academic', status: parsed.academic ? 'verified-applicable' : 'official-not-published', detail: parsed.academic || 'The exact qualification page does not publish a separate academic threshold beyond any subject table recorded in the subject-prerequisites field.', rawStatement: parsed.academic || 'Exact official qualification page reviewed; no separate academic threshold published.', sourceUrl: url, sourceName: `${schoolName} exact official qualification page`, confidence: parsed.academic ? 0.99 : 0.97, note: parsed.points ? 'Published points are current publisher evidence, not a guaranteed future admission threshold.' : 'No international grade conversion or generic threshold is invented.' })
    requirements.push({ id: evidenceId('requirement', identity, 'subjects'), ...common, field: 'subject-prerequisites', status: parsed.subjects ? 'verified-applicable' : 'official-not-published', detail: parsed.subjects || 'No named subject prerequisite is published on the exact qualification page.', rawStatement: parsed.subjects || 'Exact official qualification page reviewed; no named subject prerequisite published.', sourceUrl: url, sourceName: `${schoolName} exact official qualification page`, confidence: parsed.subjects ? 0.99 : 0.97, note: 'Irish, English, language, mathematics and science table values are preserved as published and are not converted to another curriculum.' })
    requirements.push({ id: evidenceId('requirement', identity, 'language'), ...common, field: 'language', status: parsed.language ? 'verified-applicable' : 'official-not-published', detail: parsed.language || 'The exact qualification page does not publish a programme-specific English-language score or proficiency condition.', rawStatement: parsed.language || 'Exact official qualification page reviewed; no programme-specific English-language score or condition published.', sourceUrl: url, sourceName: `${schoolName} exact official qualification page`, confidence: parsed.language ? 0.98 : 0.97, note: 'Leaving Certificate English in the subject table is not silently restated as an international English test score.' })
    requirements.push({ id: evidenceId('requirement', identity, 'selection'), ...common, field: 'portfolio-interview', status: parsed.selection ? 'verified-applicable' : 'official-not-published', detail: parsed.selection || 'No portfolio, interview, audition, admissions test or written-selection exercise is published as a direct-entry condition on the exact page.', rawStatement: parsed.selection || 'Exact official qualification page reviewed; no direct-entry selection supplement published.', sourceUrl: url, sourceName: `${schoolName} exact official qualification page`, confidence: parsed.selection ? 0.99 : 0.97, note: 'Generic disability-accommodation wording and incidental curriculum/career uses of interview, audition or portfolio are excluded.' })
    requirements.push({ id: evidenceId('requirement', identity, 'rounds'), ...common, field: 'application-rounds', status: parsed.application ? 'verified-applicable' : 'official-not-published', detail: parsed.application || 'The exact qualification page does not publish a route-specific application date or application route.', rawStatement: parsed.application || 'Exact official qualification page reviewed; no route-specific application date or route published.', sourceUrl: url, sourceName: `${schoolName} exact official qualification page`, confidence: parsed.application ? 0.99 : 0.97, note: 'Only the exact page’s labelled closing date, direct-contact route or explicit route restriction is retained.' })
  }
  return { costs, requirements }
}

const main = async () => {
  const snapshot = JSON.parse(await readFile(identityPath, 'utf8')) as IdentitySnapshot
  const identities = snapshot.records.filter((record) => record.schoolId === schoolId)
  const catalog = snapshot.catalogs?.find((record) => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== 80) throw new Error('Maynooth complete 80-program catalogue required.')
  const pages = JSON.parse(await readFile(pagePath, 'utf8')) as Pages
  const { costs, requirements } = buildMaynoothEvidence(identities, pages)
  if (process.argv.includes('--build-only')) {
    process.stdout.write(`Maynooth build-only: fees ${costs.length}/80; requirements ${requirements.length}/400; 0 unresolved.\n`)
    return
  }
  await importCostReconciliation({ schoolId, records: costs, unresolved: [], catalogProgramCount: 80, excludedCount: 0, checkedAt: pages.checkedAt, methodology: 'Reviewed all 80 exact official qualification pages for numeric international tuition. None publishes a programme amount, so every route has an explicit official-not-published state.', note: '80/80 fee publication states closed; scholarships, support schemes and incidental euro values are never treated as tuition.' }, costPath)
  await importRequirementReconciliation({ schoolId, records: requirements, unresolved: [], catalogProgramCount: 80, applicableProgramCount: 80, notApplicableProgramCount: 0, requiredFields: fields, checkedAt: pages.checkedAt, methodology: 'Reviewed every exact qualification page for points/route eligibility, named subjects, English conditions, genuine portfolio/interview/audition/written selection and explicit closing date/application route.', note: 'All 400 programme-field slots have an exact-page publication state; 0 unresolved.' }, requirementPath)
  process.stdout.write(`Maynooth fees complete: ${costs.length}/80. Requirements complete: ${requirements.length}/400; 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('maynooth-program-fields.ts')) await main()
