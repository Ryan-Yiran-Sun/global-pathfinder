import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type AuditRecord = {
  officialName: string
  programUrl: string
  academic: { status: 'resolved' | 'unresolved'; atar?: number; ib?: number; rawStatement: string }
  subjectPrerequisites: { status: 'published' | 'not-published'; rawStatement: string }
  selection: { status: 'candidate' | 'not-detected'; snippets: string[] }
  applicationRounds: { status: 'program-specific-candidate' | 'route-level'; snippets: string[] }
}
type Audit = { checkedAt: string; expectedProgramCount: number; invariant: { unresolvedPages: number }; records: AuditRecord[] }
type Route = {
  checkedAt: string
  academicYear: string
  sources: Record<'english' | 'rounds' | 'internationalEntry', { url: string; name: string }>
  statements: Record<'language' | 'rounds' | 'internationalEntry', { detail: string; rawStatement: string }>
}

const schoolId = 'catalog-australia-0'
const root = process.cwd()
const identityPath = resolve(root, 'src/data/program-identities.verified.json')
const requirementPath = resolve(root, 'src/data/program-requirement-evidence.verified.json')
const auditPath = resolve(root, 'docs/requirement-evidence/anu/2026-exact-program-field-audit.json')
const routePath = resolve(root, 'docs/requirement-evidence/anu/2026-27-international-route.json')
const fields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']
const key = (identity: UndergraduateProgramIdentity) => identity.canonicalProgramKey || identity.programUrl
const programCode = (identity: UndergraduateProgramIdentity) => identity.programUrl.split('/').filter(Boolean).at(-1)?.toUpperCase() || ''
const evidenceId = (identity: UndergraduateProgramIdentity, field: string) => `requirement-anu-${createHash('sha1').update(key(identity)).digest('hex').slice(0, 12)}-${field}`
const concise = (value: string, max = 1800) => value.length <= max ? value : `${value.slice(0, max).trim()}...`
const notApplicable = new Map([
  ['ELANG', 'This concurrent diploma is not available to international students in Australia on a student visa (subclass 500).'],
  ['ESTD', 'The Diploma of Studies is an exit award only and cannot be commenced as a standalone program.'],
])
const selectionInterpretations: Record<string, string> = {
  'Bachelor of Accounting (Honours)': 'Applicants need confirmation from an Honours supervisor and an interview with the Honours Convener, in addition to the published academic conditions.',
  'Bachelor of Actuarial Studies (Honours)': 'Applicants submit a Statement of Purpose covering motivation, proposed research or interests, and career contribution; an agreed supervisor is highly desirable.',
  'Bachelor of Asian Studies (Honours)': 'Applicants need written support from an identified thesis supervisor, a research proposal, and CAP Honours Committee approval of that proposal.',
  'Bachelor of Business Administration (Honours)': 'Applicants nominate a proposed supervisor and general research area with the required application documentation.',
  'Bachelor of Design': 'Direct entry requires completion of Australian Year 12 or equivalent, an interview and a portfolio. Applicants register for the interview and upload the portfolio after lodging the university application.',
  'Bachelor of Economics (Honours)': 'Applicants provide a research proposal and evidence of a potential thesis-supervision arrangement and must be available for an RSE interview, which may be waived where suitability is already clear.',
  'Bachelor of Finance (Honours)': 'Applicants submit a Statement of Purpose covering motivation, proposed research or interests, and career contribution; an agreed supervisor is highly desirable.',
  'Bachelor of Health Science': 'A Bachelor of Health Science Supplementary Form is compulsory for all applicants; the exact program page directs each applicant route to the live form for its deadline.',
  'Bachelor of International Business (Honours)': 'Applicants nominate a proposed supervisor and general research area with the required application documentation.',
  'Bachelor of International Security Studies (Honours)': 'Applicants need written support from an identified thesis supervisor, a research proposal, and CAP Honours Committee approval of that proposal.',
  'Bachelor of Pacific Studies (Honours)': 'Applicants need written support from an identified thesis supervisor, a research proposal, and CAP Honours Committee approval of that proposal.',
  'Bachelor of Philosophy (Honours) - Science': 'The compulsory supplementary form is used to assess suitability in addition to the published academic conditions.',
  'Bachelor of Philosophy, Neuroscience, and Psychology': 'The compulsory supplementary form assesses suitability; the exact page states that places are capped. Its embedded 2024 deadlines are historical and are not reused as current dates.',
  'Bachelor of Science (Psychology) (Honours)': 'Applicants from other Australian universities provide evidence of APAC accreditation; overseas qualifications require an Australian Psychological Society comparability assessment.',
  'Bachelor of Statistics (Honours)': 'Applicants submit a Statement of Purpose covering motivation, proposed research or interests, and career contribution; an agreed supervisor is highly desirable.',
  'Bachelor of Visual Arts': 'Direct entry requires completion of Australian Year 12 or equivalent, an interview and a portfolio. Applicants register directly with the ANU School of Art and Design after lodging the university application.',
}
const selectionFalsePositives: Record<string, string> = {
  'Bachelor of Advanced Computing (Research and Development) (Honours)': 'The published interview applies only to current ANU students seeking an internal program transfer; it is not a direct-entry interview requirement.',
  'Bachelor of Science': 'The APAC-accreditation text concerns a later psychology Honours pathway inside the degree; it is not a direct-entry supplement for the Bachelor of Science.',
}
const additionalCriteriaWithoutCurrentDate = new Set([
  'Bachelor of Design',
  'Bachelor of Health Science',
  'Bachelor of Philosophy (Honours) - Science',
  'Bachelor of Philosophy, Neuroscience, and Psychology',
  'Bachelor of Visual Arts',
])

const main = async () => {
  const snapshot = JSON.parse(await readFile(identityPath, 'utf8')) as IdentitySnapshot
  const identities = snapshot.records.filter(record => record.schoolId === schoolId)
  const catalog = snapshot.catalogs?.find(record => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== 96 || identities.length !== 96) throw new Error('ANU complete 96-program catalog is required before requirement import.')
  const audit = JSON.parse(await readFile(auditPath, 'utf8')) as Audit
  if (audit.expectedProgramCount !== 96 || audit.invariant.unresolvedPages !== 0 || audit.records.length !== 96) throw new Error('ANU complete exact-program field audit is required before import.')
  const audited = new Map(audit.records.map(record => [record.programUrl.toLowerCase(), record]))
  const route = JSON.parse(await readFile(routePath, 'utf8')) as Route
  const records: ProgramRequirementEvidence[] = []
  let applicableProgramCount = 0
  let notApplicableProgramCount = 0

  for (const identity of identities) {
    const code = programCode(identity)
    const page = audited.get(identity.programUrl.toLowerCase())
    if (!page || page.academic.status !== 'resolved') throw new Error(`ANU unresolved exact program audit: ${identity.officialName}.`)
    const common = { schoolId, officialName: identity.officialName, programUrl: identity.programUrl, canonicalProgramKey: key(identity), audience: 'international' as const, academicYear: route.academicYear, checkedAt: route.checkedAt, accessMethod: 'direct-official-page' as const }
    const nonApplicableReason = notApplicable.get(code)
    if (nonApplicableReason) {
      notApplicableProgramCount += 1
      records.push({ id: evidenceId(identity, 'not-applicable'), ...common, field: 'academic', status: 'verified-not-applicable', detail: nonApplicableReason, rawStatement: page.academic.rawStatement, sourceUrl: identity.programUrl, sourceName: 'ANU exact official 2026 program page', confidence: 0.99, note: 'One explicit not-applicable record closes this program for the international student-visa/direct-entry audience; ordinary application fields are intentionally not attached.' })
      continue
    }
    applicableProgramCount += 1
    const displayedScores = [page.academic.atar !== undefined ? `ATAR ${page.academic.atar}` : '', page.academic.ib !== undefined ? `IB ${page.academic.ib}` : ''].filter(Boolean).join(' and ')
    records.push({ id: evidenceId(identity, 'academic'), ...common, curriculum: page.academic.ib !== undefined ? 'International Baccalaureate / equivalent international qualification' : 'International qualification / prior degree as specified', field: 'academic', status: 'verified-applicable', detail: displayedScores ? `The exact 2026 program page displays ${displayedScores}. International qualifications are assessed through the corresponding equivalent-selection-rank table; all program-specific conditions still apply and meeting a minimum does not guarantee admission.` : `The exact 2026 program page publishes program-specific academic conditions without a single displayed IB score: ${concise(page.academic.rawStatement, 1200)}`, rawStatement: page.academic.rawStatement, sourceUrl: identity.programUrl, sourceName: 'ANU exact official 2026 program Admission Requirements page', confidence: 0.99, note: 'Exact program evidence takes precedence over a generic country conversion. No admission probability or unpublished threshold is inferred.' })
    records.push({ id: evidenceId(identity, 'subjects'), ...common, field: 'subject-prerequisites', status: page.subjectPrerequisites.status === 'published' ? 'verified-applicable' : 'official-not-published', detail: page.subjectPrerequisites.status === 'published' ? concise(page.subjectPrerequisites.rawStatement) : 'The exact current 2026 program page does not publish a dedicated Prerequisites section. Program-level academic conditions and later course prerequisites remain separate.', rawStatement: page.subjectPrerequisites.rawStatement, sourceUrl: identity.programUrl, sourceName: 'ANU exact official 2026 program page', confidence: page.subjectPrerequisites.status === 'published' ? 0.99 : 0.97, note: page.subjectPrerequisites.status === 'published' ? 'The wording is retained exactly enough to distinguish a formal prerequisite from assumed or recommended knowledge.' : 'Evidence-backed non-publication; this does not claim that every course inside the program has no prerequisite.' })
    records.push({ id: evidenceId(identity, 'language'), ...common, field: 'language', status: 'verified-applicable', detail: route.statements.language.detail, rawStatement: route.statements.language.rawStatement, sourceUrl: route.sources.english.url, sourceName: route.sources.english.name, confidence: 0.99, note: 'The current overview publishes accepted evidence routes but refers to the official policy for exact score tables; no universal score is invented.' })

    const interpretation = selectionInterpretations[identity.officialName]
    const falsePositive = selectionFalsePositives[identity.officialName]
    if (page.selection.status === 'candidate' && !interpretation && !falsePositive) throw new Error(`ANU selection candidate lacks manual interpretation: ${identity.officialName}.`)
    const selectionStatus: ProgramRequirementEvidence['status'] = interpretation ? 'verified-applicable' : 'official-not-published'
    records.push({ id: evidenceId(identity, 'selection'), ...common, field: 'portfolio-interview', status: selectionStatus, detail: interpretation || falsePositive || 'The exact program admission, other-requirements and further-information sections do not publish a portfolio, audition, interview or additional selection submission for this application route.', rawStatement: interpretation || falsePositive ? page.selection.snippets.join(' ') : 'Exact 2026 program selection-relevant sections reviewed; no direct-entry selection supplement was published.', sourceUrl: identity.programUrl, sourceName: 'ANU exact official 2026 program page', confidence: interpretation ? 0.99 : 0.97, note: falsePositive ? 'Manual exception review prevents an internal transfer or later progression condition from becoming a direct-entry requirement.' : interpretation ? 'Manual exception review confirmed this as an application-stage selection or supplemental-material condition.' : 'Keyword absence alone was not used: admission, prerequisites, other requirements and further information were all reviewed by the audit.' })

    const separateHonoursRoute = code.startsWith('H')
    const exactRound = page.applicationRounds.status === 'program-specific-candidate'
    const lacksCurrentAdditionalDate = additionalCriteriaWithoutCurrentDate.has(identity.officialName)
    let roundStatus: ProgramRequirementEvidence['status'] = 'verified-applicable'
    let roundDetail = route.statements.rounds.detail
    let roundRaw = route.statements.rounds.rawStatement
    let roundSourceUrl = route.sources.rounds.url
    let roundSourceName = route.sources.rounds.name
    let roundNote = 'Current route-level dates apply unless the exact page publishes additional selection criteria or a separate Honours route. IB, Australian Year 12 and NCEA applicants use UAC dates instead.'
    if (lacksCurrentAdditionalDate) {
      roundStatus = 'official-not-published'
      roundDetail = 'This program has additional selection criteria and the current common international page says its application deadline may vary. The exact 2026 program page directs applicants to the live supplemental/selection source but does not publish a current future deadline that can be safely imported.'
      roundRaw = page.applicationRounds.snippets.join(' ') || page.academic.rawStatement
      roundSourceUrl = identity.programUrl
      roundSourceName = 'ANU exact official 2026 program page'
      roundNote = 'Historical or route-relative dates are retained in raw evidence but are not reused as current deadlines.'
    } else if (exactRound) {
      roundDetail = concise(page.applicationRounds.snippets.join(' '), 2400)
      roundRaw = page.applicationRounds.snippets.join(' ')
      roundSourceUrl = identity.programUrl
      roundSourceName = 'ANU exact official 2026 program page'
      roundNote = 'Exact program-specific 2026 application dates override common international dates. They are edition-specific and are not represented as 2027 deadlines.'
    } else if (separateHonoursRoute) {
      roundStatus = 'official-not-published'
      roundDetail = 'This is a separately applied Honours program. The exact 2026 page does not publish a future application deadline, and the common first-degree international dates are not substituted.'
      roundRaw = 'Exact 2026 Honours program page reviewed; no future program-specific application deadline was published.'
      roundSourceUrl = identity.programUrl
      roundSourceName = 'ANU exact official 2026 program page'
      roundNote = 'A separate Honours application route is not conflated with direct first-year undergraduate deadlines.'
    }
    records.push({ id: evidenceId(identity, 'rounds'), ...common, field: 'application-rounds', status: roundStatus, detail: roundDetail, rawStatement: roundRaw, sourceUrl: roundSourceUrl, sourceName: roundSourceName, confidence: 0.99, note: roundNote })
  }

  await importRequirementReconciliation({ schoolId, records, unresolved: [], catalogProgramCount: identities.length, applicableProgramCount, notApplicableProgramCount, requiredFields: fields, checkedAt: route.checkedAt, methodology: 'Parsed all 96 cached exact 2026 program pages, preserving exact academic and prerequisite text. Manually classified every supplemental-material keyword candidate, separated internal transfers and later pathways from direct entry, and used exact program dates ahead of route-wide dates. Two programs receive explicit international-audience non-applicable closure.', note: `${applicableProgramCount} programs have all five field slots closed; ${notApplicableProgramCount} programs have explicit non-applicable closure. No cached official page was refetched.`, }, requirementPath)
  process.stdout.write(`ANU requirements complete: ${records.length} evidence records; ${applicableProgramCount} applicable programs x 5 fields + ${notApplicableProgramCount} not-applicable programs; 0 unresolved.\n`)
}

await main()
