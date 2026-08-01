import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type PageAudit = { expectedProgramCount: number; resolvedCount: number; unresolvedCount: number; records: Array<{ officialName: string; programUrl: string; identityConfirmed: boolean; evidencePath: string }> }
type OfficialSnapshot = {
  checkedAt: string
  academicYear: string
  sourceUrl: string
  sourceName: string
  statements: Record<string, { detail: string; rawStatement: string; sourceUrl?: string; sourceName?: string }>
}

const schoolId = 'catalog-united-states-28'
const schoolName = 'University of California Irvine'
const root = process.cwd()
const identityPath = resolve(root, 'src/data/program-identities.verified.json')
const costPath = resolve(root, 'src/data/program-cost-evidence.verified.json')
const requirementPath = resolve(root, 'src/data/program-requirement-evidence.verified.json')
const pageAuditPath = resolve(root, 'docs/requirement-evidence/uc-irvine/2026-27-exact-program-page-audit.json')
const feePolicyPath = resolve(root, 'docs/fee-evidence/uc-irvine/2026-27-international-undergraduate-cost-of-attendance.json')
const routePolicyPath = resolve(root, 'docs/requirement-evidence/uc-irvine/2026-27-international-first-year-route.json')
const canonical = (value: string) => { const url = new URL(value); url.hash = ''; return url.toString().replace(/\/$/, '') }
const key = (value: string) => canonical(value).toLowerCase()
const id = (kind: string, url: string, suffix: string) => `${kind}-uci-${createHash('sha1').update(key(url)).digest('hex').slice(0, 10)}-${suffix}`
const fields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']
const feeExceptions: Record<string, { detail: string; rawStatement: string }> = {
  'Art, B.A.': {
    detail: 'The exact Art page warns that some courses may assess a separate materials fee; the amount and affected courses are published in the live Schedule of Classes and are not included as a fixed amount in this annual range.',
    rawStatement: 'Students may be assessed a course materials fee for certain courses. Consult the online Schedule of Classes for the most up-to-date information about which courses require a materials fee and the amount of the fee.',
  },
  'Music, B.Mus.': {
    detail: 'The exact Bachelor of Music page publishes a separate quarterly laboratory fee for students enrolled in specified individual-lesson courses; no current amount is stated on the program page, so it remains an explicit variable addition to the annual range.',
    rawStatement: 'To help support the extra cost of individual lesson instruction, the Claire Trevor School of the Arts charges a quarterly laboratory fee for students enrolled in those courses (MUSIC 65-68, MUSIC 165-168).',
  },
}
const selectionExceptions: Record<string, { status: ProgramRequirementEvidence['status']; detail: string; rawStatement: string; note: string }> = {
  'Art, B.A.': {
    status: 'verified-applicable',
    detail: 'Applicants must submit a portfolio of 10 recent original artwork images or up to three videos totalling no more than five minutes, together with a one-page artist statement. The Art Department reviews creative work, ideas and fit with the applicant’s interests.',
    rawStatement: 'Applicants must present a portfolio of 10 images of recent original artwork or up to three videos totaling no more than 5 minutes in duration as well as a one-page artist statement. All portfolios are reviewed by the Art Department faculty.',
    note: 'Exact current Art B.A. admission section; later honors-program Slideroom materials and May 15 deadline are not conflated with direct major admission.',
  },
  'Dance, B.A.': {
    status: 'verified-applicable',
    detail: 'Potential first-year and transfer Dance majors must complete the department annual entrance audition and demonstrate technical and creative promise. First-year applicants should be at technique level II in at least one of ballet, modern or jazz.',
    rawStatement: 'In addition to meeting the general requirements for admission to UCI, applicants must demonstrate technical and creative promise. The Department holds annual entrance auditions for potential freshmen and transfer students during the winter quarter prior to the fall quarter when entrance is anticipated.',
    note: 'Exact first-year/transfer Dance admission condition, not an honors or post-enrolment requirement.',
  },
  'Dance, B.F.A.': {
    status: 'verified-applicable',
    detail: 'Potential first-year and transfer Dance majors must complete the department annual entrance audition and demonstrate technical and creative promise. Choreography specialization later requires faculty approval; Performance does not require approval beyond the Dance-major entrance audition.',
    rawStatement: 'The Department holds annual entrance auditions for potential freshmen and transfer students during the winter quarter prior to the fall quarter when entrance is anticipated. Admission to the B.F.A. program with a specialization in Choreography is by faculty approval only.',
    note: 'The evidence separates entrance audition from later specialization approval.',
  },
  'Drama, B.A.': {
    status: 'verified-applicable',
    detail: 'No audition is required for admission to the Drama major. Applicants may optionally submit an audition or portfolio based on specialization; the supplemental portion is optional and must not be scored as a mandatory condition.',
    rawStatement: 'There currently is no audition required for admittance into the Drama major. Applicants to the drama major have the option of submitting an audition or portfolio based on their specialization. This supplemental portion is optional.',
    note: 'Optional direct-entry evidence is preserved as optional. Honors auditions and portfolio reviews later in the degree are excluded from first-year admission.',
  },
  'Music, B.Mus.': {
    status: 'verified-applicable',
    detail: 'Admission to the Bachelor of Music degree is by audition. Auditions are held in late January for entry in the following fall and apply to new, transfer and current UCI applicants.',
    rawStatement: 'Admission to the B.Mus. degree program is by audition. Auditions are held in late January each year and all students (including new applicants, transfer applicants, and currently enrolled UCI students wishing to add the B.Mus. as a second major) must audition at that time for entry into the B.Mus. degree in the following fall.',
    note: 'Exact published Bachelor of Music admission condition.',
  },
  'Music Theatre, B.F.A.': {
    status: 'verified-applicable',
    detail: 'This is not a direct first-year B.F.A. entry route. Students enter as Drama majors, complete the required Music Theatre Workshop pathway and may then audition to declare the B.F.A.; auditions are held three times per year and require a 3.0 GPA in prior music-theatre courses.',
    rawStatement: 'Drama majors may audition for the program upon acceptance into the Music Theatre Workshop, Level III. B.F.A. auditions are held three times per year: during Welcome Week and finals week of the fall and winter quarters. A grade point average of 3.0 in music theatre courses completed prior to the B.F.A. audition is required.',
    note: 'Internal progression is explicitly distinguished from direct first-year admission.',
  },
}

const main = async () => {
  const snapshot = JSON.parse(await readFile(identityPath, 'utf8')) as IdentitySnapshot
  const identities = snapshot.records.filter(record => record.schoolId === schoolId)
  const catalog = snapshot.catalogs?.find(record => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== 85 || identities.length !== 85) throw new Error('UCI complete 85-program catalog is required before field import.')
  const pageAudit = JSON.parse(await readFile(pageAuditPath, 'utf8')) as PageAudit
  if (pageAudit.expectedProgramCount !== 85 || pageAudit.resolvedCount !== 85 || pageAudit.unresolvedCount !== 0) throw new Error('UCI complete exact-page audit is required before field import.')
  const audited = new Map(pageAudit.records.map(record => [key(record.programUrl), record]))
  for (const identity of identities) if (!audited.get(key(identity.programUrl))?.identityConfirmed) throw new Error(`UCI exact-page identity is not confirmed: ${identity.officialName}`)

  const fee = JSON.parse(await readFile(feePolicyPath, 'utf8')) as OfficialSnapshot & { currency: 'USD'; totalFees: number; nonresidentTuitionAndFees: number; internationalAnnualTotalMin: number; internationalAnnualTotalMax: number }
  const rawFee = `${fee.statements.costOfAttendance.rawStatement} ${fee.statements.nonresident.rawStatement}`
  const costs: ProgramCostEvidence[] = identities.map(identity => {
    const exception=feeExceptions[identity.officialName]
    return {
      id: id('cost', identity.programUrl, 'international-coa'), schoolId, officialName: identity.officialName, programUrl: canonical(identity.programUrl), canonicalProgramKey: identity.canonicalProgramKey || key(identity.programUrl), audience: 'international', status: 'verified-range', currency: fee.currency, min: fee.internationalAnnualTotalMin, max: fee.internationalAnnualTotalMax, academicYear: fee.academicYear, period: 'year', standardStudyLoad: 'New full-time undergraduate; lower bound living at home, upper bound living off campus', feeBasis: `Official 2026-27 cost of attendance plus USD ${fee.nonresidentTuitionAndFees.toLocaleString()} Nonresident Tuition and Fees. Published school fees are USD ${fee.totalFees.toLocaleString()}; housing, food and personal costs vary by living arrangement.${exception?` ${exception.detail}`:''}`, rawStatement: `${rawFee}${exception?` ${exception.rawStatement}`:''}`, sourceUrl: exception?canonical(identity.programUrl):fee.sourceUrl, sourceName: exception?`${fee.sourceName} plus exact official program-page fee exception`:fee.sourceName, checkedAt: fee.checkedAt, accessMethod: 'read-only-render-of-official-page', confidence: exception?0.98:0.99, nextReviewAt: '2027-03-01', note: `The official cost table is university-wide rather than major-specific. It is joined only after all exact current program identities were checked. No claim is made that the range is a program surcharge or that every student spends the same amount.${exception?' The published extra charge has no amount on the exact page, so it is disclosed but never invented or silently folded into the numeric range.':''}`,
    }
  })
  await importCostReconciliation({ schoolId, records: costs, unresolved: [], catalogProgramCount: identities.length, checkedAt: fee.checkedAt, methodology: 'Every current exact UCI bachelor identity is linked to the official 2026-27 new-undergraduate cost-of-attendance table. International planning totals add the exact published nonresident charge to each official living-arrangement total; original fee and living-cost components remain in the evidence.', note: `All ${identities.length} current exact bachelor identities carry the official international/nonresident annual planning range of USD ${fee.internationalAnnualTotalMin.toLocaleString()}-${fee.internationalAnnualTotalMax.toLocaleString()}.`, excludedCount: 0 }, costPath)

  const route = JSON.parse(await readFile(routePolicyPath, 'utf8')) as OfficialSnapshot
  const records: ProgramRequirementEvidence[] = []
  for (const identity of identities) {
    const common = { schoolId, officialName: identity.officialName, programUrl: canonical(identity.programUrl), canonicalProgramKey: identity.canonicalProgramKey || key(identity.programUrl), audience: 'international' as const, academicYear: route.academicYear, checkedAt: route.checkedAt, accessMethod: 'read-only-render-of-official-page' as const }
    records.push({ id: id('requirement', identity.programUrl, 'academic'), ...common, curriculum: 'International first-year', field: 'academic', status: 'verified-applicable', detail: route.statements.academic.detail, rawStatement: route.statements.academic.rawStatement, sourceUrl: route.sourceUrl, sourceName: route.sourceName, confidence: 0.99, note: 'Official international first-year minimum; comprehensive review means meeting it does not guarantee admission.' })
    records.push({ id: id('requirement', identity.programUrl, 'subject-prerequisites'), ...common, field: 'subject-prerequisites', status: 'verified-applicable', detail: route.statements.subjects.detail, rawStatement: route.statements.subjects.rawStatement, sourceUrl: route.sourceUrl, sourceName: route.sourceName, confidence: 0.99, note: 'Published UC/UCI first-year subject pattern. Transfer-only and post-enrolment major course requirements are not promoted to first-year prerequisites.' })
    records.push({ id: id('requirement', identity.programUrl, 'language'), ...common, field: 'language', status: 'verified-applicable', detail: route.statements.language.detail, rawStatement: route.statements.language.rawStatement, sourceUrl: route.sourceUrl, sourceName: route.sourceName, confidence: 0.99, note: 'Official language-of-instruction rule and accepted score thresholds; citizenship alone does not determine whether evidence is required.' })
    const selection = selectionExceptions[identity.officialName]
    records.push({ id: id('requirement', identity.programUrl, 'portfolio-interview'), ...common, field: 'portfolio-interview', status: selection?.status || 'official-not-published', detail: selection?.detail || 'The current exact official program page does not publish a first-year portfolio, audition, interview or supplemental program application condition beyond the university application route.', rawStatement: selection?.rawStatement || 'Exact current program page reviewed; no first-year program-specific portfolio, audition, interview or supplemental application condition was published.', sourceUrl: canonical(identity.programUrl), sourceName: `${schoolName} exact official program page`, confidence: selection ? 0.99 : 0.97, note: selection?.note || 'Evidence-backed non-publication for this page and edition; honors, change-of-major and course-level selection language was not misclassified as first-year admission.' })
    records.push({ id: id('requirement', identity.programUrl, 'rounds'), ...common, field: 'application-rounds', status: 'verified-applicable', detail: route.statements.rounds.detail, rawStatement: route.statements.rounds.rawStatement, sourceUrl: route.statements.rounds.sourceUrl || route.sourceUrl, sourceName: route.statements.rounds.sourceName || route.sourceName, confidence: 0.99, note: 'Official fall first-year UC application period currently published by UCI; applicants must recheck the live page for their exact application cycle.' })
  }
  await importRequirementReconciliation({ schoolId, records, unresolved: [], catalogProgramCount: identities.length, applicableProgramCount: identities.length, notApplicableProgramCount: 0, requiredFields: fields, checkedAt: route.checkedAt, methodology: 'Joined official UCI international first-year academic, subject-pattern, language and fall application-period evidence only after all current exact program pages were resolved. Each exact page separately closes the selection field; direct-entry required or optional selection, internal progression and non-publication remain distinct.', note: `All five application-field slots are closed for all ${identities.length} current exact bachelor identities. Six program identities carry published required, optional or internal-progression selection evidence; all other selection slots reflect exact-page non-publication, not an assumption.`, }, requirementPath)
  process.stdout.write(`UCI fees complete: ${costs.length}/${identities.length}. Requirements complete: ${records.length} evidence records across ${identities.length * fields.length} field slots; 0 unresolved.\n`)
}

await main()
