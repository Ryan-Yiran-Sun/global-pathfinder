import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'
import type { UvaDirectory } from './uva-undergraduate-catalog'

const schoolId = 'catalog-netherlands-0'
const schoolName = 'University of Amsterdam'
const evidencePath = resolve(process.cwd(), 'docs/catalog-evidence/uva/bachelors-list.official.json')
const identityPath = resolve(process.cwd(), 'src/data/program-identities.verified.json')
const compactHtml = (value = '') => value.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim()
const evidenceId = (kind: string, identity: UndergraduateProgramIdentity, suffix: string) => `${kind}-uva-${createHash('sha1').update(identity.canonicalProgramKey || identity.programUrl).digest('hex').slice(0, 12)}-${suffix}`

export const buildUvaEvidence = (identities: UndergraduateProgramIdentity[], snapshot: UvaDirectory, checkedAt: string) => {
  const byUrl = new Map(snapshot.items.map(row => { const url = new URL(row.url); url.search = ''; url.hash = ''; return [url.toString().replace(/\/$/, ''), row] }))
  if (identities.length !== 64 || byUrl.size !== 64) throw new Error(`${schoolName}: expected 64 exact identities and API items.`)
  const costs: ProgramCostEvidence[] = []
  const requirements: ProgramRequirementEvidence[] = []

  for (const identity of identities) {
    const row = byUrl.get(identity.canonicalProgramKey || identity.programUrl)
    if (!row) throw new Error(`${schoolName}: missing structured item for ${identity.officialName}.`)
    const common = { schoolId, officialName: identity.officialName, programUrl: identity.programUrl, canonicalProgramKey: identity.canonicalProgramKey || identity.programUrl, audience: 'international' as const, academicYear: `2026/27 official catalogue checked ${checkedAt}`, checkedAt, accessMethod: 'official-api' as const }
    const academic = compactHtml(row.admissionCriteria)
    const profileSubjects = [row.profileCmAdditionalRequirements, row.profileEmAdditionalRequirements, row.profileNgAdditionalRequirements, row.profileNtAdditionalRequirements].map(compactHtml).filter(Boolean)
    const subjects = [...new Set(profileSubjects)].join(' | ')
    const conditions = [...new Set((row.conditionsForAdmission || []).map(compactHtml).filter(Boolean))].join(' | ')
    const selection = /\b(?:portfolio|interview|audition|selection|matching|admission test|entrance exam)\b/i.test(conditions) ? conditions : ''

    costs.push({ id: evidenceId('cost', identity, 'international'), ...common, status: compactHtml(row.costs) ? 'verified-fixed' : 'official-not-published', period: 'year', feeBasis: compactHtml(row.costs) || 'The official structured programme record does not publish a numeric international tuition amount.', rawStatement: compactHtml(row.costs) || 'Official programme-list API field costs is empty; no programme tuition amount published.', sourceUrl: identity.sourceUrl, sourceName: 'UvA official programme-list API record', confidence: compactHtml(row.costs) ? 0.98 : 0.99, nextReviewAt: '2027-04-01', note: 'No institutional average, statutory fee, or fee from another programme is substituted.' })
    requirements.push(field(identity, common, 'academic', academic, 'Secondary diploma / academic criterion', 'The structured programme record does not publish a separate academic criterion.'))
    requirements.push(field(identity, common, 'subject-prerequisites', subjects, 'Dutch-profile additional requirements', 'No named profile/subject prerequisite is published in the structured programme record.'))
    requirements.push(field(identity, common, 'language', '', 'Language admission requirement', 'The structured programme record publishes teaching language but no IELTS, TOEFL, Dutch-proficiency or other admission-language threshold; teaching language is not substituted for a test requirement.'))
    requirements.push(field(identity, common, 'portfolio-interview', selection, 'Non-academic selection requirement', 'No portfolio, interview, audition, matching or admissions-test condition is published in the structured programme record.'))
    requirements.push(field(identity, common, 'application-rounds', '', 'Application timing', 'No programme-specific application round or deadline is published in the structured programme record.'))
  }
  return { costs, requirements }
}

const field = (identity: UndergraduateProgramIdentity, common: Record<string, unknown>, fieldName: ProgramRequirementEvidence['field'], detail: string, label: string, missing: string): ProgramRequirementEvidence => ({ id: evidenceId('requirement', identity, fieldName), ...common, field: fieldName, status: detail ? 'verified-applicable' : 'official-not-published', detail: detail || missing, rawStatement: detail || missing, sourceUrl: identity.sourceUrl, sourceName: 'UvA official programme-list API record', confidence: detail ? 0.99 : 0.97, note: `${label}; the publication state applies to this exact UUID-backed programme record.` } as ProgramRequirementEvidence)

const main = async () => {
  const directory = JSON.parse(await readFile(evidencePath, 'utf8')) as UvaDirectory
  const identitySnapshot = JSON.parse(await readFile(identityPath, 'utf8')) as { records: UndergraduateProgramIdentity[] }
  const identities = identitySnapshot.records.filter(record => record.schoolId === schoolId)
  const { costs, requirements } = buildUvaEvidence(identities, directory, '2026-07-30')
  if (!process.argv.includes('--build-only')) {
    await importCostReconciliation({ schoolId, records: costs, unresolved: [], catalogProgramCount: identities.length, excludedCount: 0, checkedAt: '2026-07-30', methodology: 'Mapped every exact UUID-backed UvA bachelor record to its own official structured programme record. A numeric international tuition amount is retained only when that exact record publishes it; empty cost fields remain official-not-published and no statutory or institutional average is substituted.', note: '64 exact programme fee publication states closed; 0 unresolved.' }, resolve(process.cwd(), 'src/data/program-cost-evidence.verified.json'))
    await importRequirementReconciliation({ schoolId, records: requirements, unresolved: [], catalogProgramCount: identities.length, applicableProgramCount: identities.length, notApplicableProgramCount: 0, requiredFields: ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds'], checkedAt: '2026-07-30', methodology: 'Mapped the five required application fields to each exact UvA UUID record. Academic and profile prerequisites are retained when published. Teaching language is never substituted for an admission-language threshold, and generic admission conditions are not promoted to selection evidence without explicit selection language.', note: '64 programmes × 5 fields = 320 evidence slots; absent publication is explicit and 0 slots remain unresolved.' }, resolve(process.cwd(), 'src/data/program-requirement-evidence.verified.json'))
  }
  process.stdout.write(`UvA build-only: fees ${costs.length}/64; requirements ${requirements.length}/320; 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('uva-program-fields.ts')) await main()
