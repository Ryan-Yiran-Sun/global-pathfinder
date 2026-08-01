import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type Statement = { detail: string; rawStatement: string; sourceUrl?: string; sourceName?: string }
type FeePolicy = {
  checkedAt: string
  academicYear: string
  sourceUrl: string
  sourceName: string
  currency: 'USD'
  components: Record<string, number>
  internationalFirstYearOnCampusTotal: number
  statements: { baseCost: Statement; internationalCharges: Statement }
  calculation: string
}
type RoutePolicy = {
  checkedAt: string
  academicYear: string
  sourceUrl: string
  sourceName: string
  exactProgramReview: { catalogProgramCount: number; uniqueSubjectPageCount: number; resolvedSubjectPageCount: number }
  statements: { academic: Statement; subjects: Statement; language: Statement; interview: Statement; rounds: Statement }
  programSpecificInternalRules: Record<string, Statement>
}

const schoolId = 'catalog-united-states-31'
const schoolName = 'Brandeis University'
const root = process.cwd()
const identityPath = resolve(root, 'src/data/program-identities.verified.json')
const costPath = resolve(root, 'src/data/program-cost-evidence.verified.json')
const requirementPath = resolve(root, 'src/data/program-requirement-evidence.verified.json')
const feePolicyPath = resolve(root, 'docs/fee-evidence/brandeis/2026-27-international-first-year-cost-of-attendance.json')
const routePolicyPath = resolve(root, 'docs/requirement-evidence/brandeis/2026-27-international-first-year-route.json')
const fields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']
const canonical = (value: string) => { const url = new URL(value); url.hash = ''; return url.toString().replace(/\/$/, '') }
const identityKey = (identity: UndergraduateProgramIdentity) => identity.canonicalProgramKey || canonical(identity.programUrl).toLowerCase()
const evidenceId = (kind: string, identity: UndergraduateProgramIdentity, suffix: string) => `${kind}-brandeis-${createHash('sha1').update(identityKey(identity)).digest('hex').slice(0, 12)}-${suffix}`

const main = async () => {
  const snapshot = JSON.parse(await readFile(identityPath, 'utf8')) as IdentitySnapshot
  const identities = snapshot.records.filter(record => record.schoolId === schoolId)
  const catalog = snapshot.catalogs?.find(record => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== 48 || identities.length !== 48) throw new Error('Brandeis complete 48-major catalog is required before field import.')
  if (new Set(identities.map(identity => identityKey(identity))).size !== identities.length) throw new Error('Brandeis named-major canonical keys must remain unique when subject pages are shared.')

  const fee = JSON.parse(await readFile(feePolicyPath, 'utf8')) as FeePolicy
  const calculated = fee.components.tuitionFullTime + fee.components.studentActivityFee + fee.components.firstYearDoubleRoom + fee.components.onCampusFood + fee.components.booksAndSupplies + fee.components.personalExpenses + fee.components.internationalNewStudentFee + fee.components.internationalStudentFeePerSemester * fee.components.internationalStudentFeeSemesters + fee.components.internationalHealthPlan
  if (calculated !== 101977 || calculated !== fee.internationalFirstYearOnCampusTotal) throw new Error(`Brandeis first-year international cost calculation mismatch: ${calculated}.`)
  const costs: ProgramCostEvidence[] = identities.map(identity => ({
    id: evidenceId('cost', identity, 'international-first-year-coa'), schoolId, officialName: identity.officialName, programUrl: canonical(identity.programUrl), canonicalProgramKey: identityKey(identity), audience: 'international', status: 'verified-indicative', currency: fee.currency, min: fee.internationalFirstYearOnCampusTotal, max: fee.internationalFirstYearOnCampusTotal, academicYear: fee.academicYear, period: 'year', standardStudyLoad: 'First-year full-time undergraduate; 12-23 credits each semester; published first-year double room and on-campus food plan', feeBasis: `Official first-year international cost-of-attendance composition: USD ${fee.components.tuitionFullTime.toLocaleString()} tuition plus mandatory, housing, food, books, personal, international and health-plan components. Travel is variable and excluded.`, rawStatement: `${fee.statements.baseCost.rawStatement} ${fee.statements.internationalCharges.rawStatement}`, sourceUrl: fee.sourceUrl, sourceName: fee.sourceName, checkedAt: fee.checkedAt, accessMethod: 'read-only-render-of-official-page', confidence: 0.99, nextReviewAt: '2027-03-01', note: `Transparent calculation: ${fee.calculation} The university-wide charge schedule applies to every current major; personal spending and actual housing can vary. It is not a major-specific surcharge or an admission guarantee.`,
  }))
  await importCostReconciliation({ schoolId, records: costs, unresolved: [], catalogProgramCount: identities.length, checkedAt: fee.checkedAt, methodology: 'Mapped the one official 2026-27 university-wide full-time charge schedule to every exact current major after catalog closure. The imported amount is a transparent international first-year cost-of-attendance calculation using the published first-year double room, not tuition alone or an institution average substituted for a varying major fee.', note: `All ${identities.length} current majors carry the same official USD ${fee.internationalFirstYearOnCampusTotal.toLocaleString()} international first-year planning total; travel remains variable and excluded.`, excludedCount: 0 }, costPath)

  const route = JSON.parse(await readFile(routePolicyPath, 'utf8')) as RoutePolicy
  if (route.exactProgramReview.catalogProgramCount !== identities.length || route.exactProgramReview.resolvedSubjectPageCount !== route.exactProgramReview.uniqueSubjectPageCount) throw new Error('Brandeis exact subject-page review is incomplete.')
  const requirements: ProgramRequirementEvidence[] = []
  for (const identity of identities) {
    const common = { schoolId, officialName: identity.officialName, programUrl: canonical(identity.programUrl), canonicalProgramKey: identityKey(identity), audience: 'international' as const, academicYear: route.academicYear, checkedAt: route.checkedAt, accessMethod: 'read-only-render-of-official-page' as const }
    requirements.push({ id: evidenceId('requirement', identity, 'academic'), ...common, curriculum: 'International first-year', field: 'academic', status: 'verified-applicable', detail: route.statements.academic.detail, rawStatement: route.statements.academic.rawStatement, sourceUrl: route.sourceUrl, sourceName: route.sourceName, confidence: 0.99, note: 'Official document set and review route. No unpublished minimum or predicted admission probability is invented.' })
    requirements.push({ id: evidenceId('requirement', identity, 'subjects'), ...common, field: 'subject-prerequisites', status: 'official-not-published', detail: route.statements.subjects.detail, rawStatement: route.statements.subjects.rawStatement, sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact Provisional 2026-2027 subject page`, confidence: 0.97, note: 'Exact-page non-publication is not treated as evidence that course rigor, preparation or later declaration requirements are irrelevant.' })
    requirements.push({ id: evidenceId('requirement', identity, 'language'), ...common, field: 'language', status: 'verified-applicable', detail: route.statements.language.detail, rawStatement: route.statements.language.rawStatement, sourceUrl: route.sourceUrl, sourceName: route.sourceName, confidence: 0.99, note: 'Accepted tests and waiver route are official. No score threshold is added because the current page does not publish one.' })
    const internalRule = route.programSpecificInternalRules[identity.officialName]
    requirements.push({ id: evidenceId('requirement', identity, 'selection'), ...common, field: 'portfolio-interview', status: 'verified-applicable', detail: `${route.statements.interview.detail}${internalRule ? ` ${internalRule.detail}` : ' The exact major page does not publish a separate direct first-year portfolio, audition or supplemental selection step.'}`, rawStatement: `${route.statements.interview.rawStatement}${internalRule ? ` ${internalRule.rawStatement}` : ''}`, sourceUrl: internalRule ? canonical(identity.programUrl) : route.sourceUrl, sourceName: internalRule ? `${schoolName} admissions route and exact program page` : route.sourceName, confidence: 0.98, note: internalRule ? 'International interview guidance and later internal major/track selection are explicitly separated; the internal rule is not promoted to a direct first-year requirement.' : 'Strongly encouraged is preserved as recommended, not rewritten as required; Brandeis-run interviews remain invitation-only.' })
    requirements.push({ id: evidenceId('requirement', identity, 'rounds'), ...common, field: 'application-rounds', status: 'official-not-published', detail: route.statements.rounds.detail, rawStatement: route.statements.rounds.rawStatement, sourceUrl: route.statements.rounds.sourceUrl || route.sourceUrl, sourceName: route.statements.rounds.sourceName || route.sourceName, confidence: 0.99, note: 'The live official table is retained for auditability, but its unlabeled cycle and already-past Spring 2026 row prevent these dates from being represented as a verified future application cycle.' })
  }
  await importRequirementReconciliation({ schoolId, records: requirements, unresolved: [], catalogProgramCount: identities.length, applicableProgramCount: identities.length, notApplicableProgramCount: 0, requiredFields: fields, checkedAt: route.checkedAt, methodology: 'Applied the current official international first-year route once across the closed 48-major catalog, while separately reviewing all 44 unique exact subject pages for direct-entry subject and selection exceptions. Shared pages do not collapse named majors. Later declaration, track, workshop and capstone rules remain distinct from first-year admission.', note: `All ${identities.length * fields.length} application-field slots are closed for ${identities.length} exact majors. International interviews remain strongly encouraged rather than required; unlabeled/stale-cycle dates are stored but blocked from future-cycle use.`, }, requirementPath)
  process.stdout.write(`Brandeis fees complete: ${costs.length}/${identities.length}. Requirements complete: ${requirements.length}/${identities.length * fields.length} field slots; 0 unresolved.\n`)
}

await main()
