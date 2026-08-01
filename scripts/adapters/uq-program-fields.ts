import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type AuditRecord = {
  officialName: string
  programUrl: string
  programCode: string
  academic: { status: 'resolved' | 'unresolved'; atar?: string; ib?: string; internationalApiUrl?: string; rawStatement: string }
  subjectPrerequisites: { status: 'published' | 'official-empty' | 'unresolved'; rawStatement: string }
  language: { status: 'published' | 'unresolved'; rawStatement: string }
  selection: { status: 'candidate' | 'not-detected'; snippets: string[] }
  applicationRounds: { status: 'published' | 'unresolved'; rawStatement: string }
  applicationRoute: { status: 'published' | 'unresolved'; rawStatement: string }
  availability: { status: 'candidate' | 'ordinary'; snippets: string[] }
}
type Audit = {
  checkedAt: string
  academicYear: string
  expectedProgramCount: number
  invariant: { unresolvedPages: number }
  records: AuditRecord[]
}

const schoolId = 'catalog-australia-2'
const root = process.cwd()
const identityPath = resolve(root, 'src/data/program-identities.verified.json')
const requirementPath = resolve(root, 'src/data/program-requirement-evidence.verified.json')
const auditPath = resolve(root, 'docs/requirement-evidence/uq/2027-exact-program-field-audit.json')
const requiredFields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']
const canonical = (value: string) => {
  const url = new URL(value)
  url.hash = ''
  url.search = ''
  return url.toString().replace(/\/$/, '')
}
const key = (identity: UndergraduateProgramIdentity) => identity.canonicalProgramKey || canonical(identity.programUrl).toLowerCase()
const evidenceId = (identity: UndergraduateProgramIdentity, field: string) => `requirement-uq-${createHash('sha1').update(key(identity)).digest('hex').slice(0, 12)}-${field}`
const concise = (value: string, max = 2400) => value.length <= max ? value : `${value.slice(0, max).trim()}...`
const pendingApproval = new Set([
  'Bachelor of Medical Science / Doctor of Medicine',
  'Bachelor of Pharmaceutics and Therapeutic Science / Doctor of Pharmacy',
])
const musicPrograms = new Set([
  'Bachelor of Music',
  'Bachelor of Music / Diploma in Languages',
  'Bachelors of Music / Arts',
  'Bachelors of Music / Business Management',
  'Bachelors of Music / Education (Secondary)',
  'Bachelors of Music / Mathematics',
  'Bachelors of Music / Science',
])
const selectionInterpretations: Record<string, string> = {
  'Bachelor of Dental Science (Honours)': 'The exact 2027 page requires UCAT ANZ from the year of application in addition to the stated academic and subject conditions. It publishes a minimum ATAR of 99.0 or equivalent but does not publish a guaranteed UCAT score or admission outcome.',
  'Bachelor of Economics (Honours)': 'The exact page permits the Executive Dean (or delegate) to require additional work or an interview when assessing whether the applicant is qualified. An interview is therefore conditional rather than universal.',
  'Bachelor of Medical Science / Doctor of Medicine': 'The Year 12 direct-entry pathway requires an adjusted ATAR of 95 or equivalent, specified subjects, a competitive UCAT ANZ aggregate score from the application year, and attendance at a multiple mini-interview (MMI). UQ does not publish a guaranteed UCAT or MMI result on this page.',
  'Bachelor of Veterinary Science (Honours)': 'Applicants must complete the Casper online situational judgement test in the application year. UQ states that selection combines 60% adjusted ATAR/tertiary selection rank and 40% Casper performance and publishes minimum values for consideration; these are not admission guarantees.',
}
const selectionDetail = (page: AuditRecord) => musicPrograms.has(page.officialName)
  ? 'The exact 2027 page requires an audition and interview with the UQ School of Music. The audition must be arranged between 1 September and 30 November in the year before commencement; repertoire should be comparable to Grade 7 AMEB. The School of Music form remains the source for exact audition dates and its own application deadline.'
  : selectionInterpretations[page.officialName]
const availabilityWarning = (page: AuditRecord) => pendingApproval.has(page.officialName)
  ? 'Important current availability condition: the exact official page states that UQ has applied for CRICOS registration and international students will be eligible only if approval is granted. The page instructs applicants to revisit it to check whether applications are open. This program must not be treated as currently open for international application until that status changes.'
  : ''

const main = async () => {
  const snapshot = JSON.parse(await readFile(identityPath, 'utf8')) as IdentitySnapshot
  const identities = snapshot.records.filter(record => record.schoolId === schoolId)
  const catalog = snapshot.catalogs?.find(record => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== 157 || identities.length !== 157) throw new Error('UQ complete 157-program 2027 international catalog is required before requirement import.')
  const audit = JSON.parse(await readFile(auditPath, 'utf8')) as Audit
  if (audit.expectedProgramCount !== 157 || audit.invariant.unresolvedPages !== 0 || audit.records.length !== 157) throw new Error('UQ complete exact-program field audit is required before import.')
  const audited = new Map(audit.records.map(record => [canonical(record.programUrl).toLowerCase(), record]))
  const records: ProgramRequirementEvidence[] = []

  for (const identity of identities) {
    const page = audited.get(canonical(identity.programUrl).toLowerCase())
    if (!page) throw new Error(`UQ exact page missing from audit: ${identity.officialName}.`)
    if (page.academic.status !== 'resolved' || page.subjectPrerequisites.status === 'unresolved' || page.language.status !== 'published' || page.applicationRounds.status !== 'published' || page.applicationRoute.status !== 'published') throw new Error(`UQ unresolved application field: ${identity.officialName}.`)
    const interpretation = selectionDetail(page)
    if (page.selection.status === 'candidate' && !interpretation) throw new Error(`UQ selection candidate lacks manual interpretation: ${identity.officialName}.`)
    if (page.selection.status === 'not-detected' && interpretation) throw new Error(`UQ manually classified selection requirement was not detected in scoped official text: ${identity.officialName}.`)
    const warning = availabilityWarning(page)
    if (page.availability.status === 'candidate' !== Boolean(warning)) throw new Error(`UQ availability candidate classification mismatch: ${identity.officialName}.`)
    const common = {
      schoolId,
      officialName: identity.officialName,
      programUrl: canonical(identity.programUrl),
      canonicalProgramKey: key(identity),
      audience: 'international' as const,
      academicYear: 'UQ 2027 international undergraduate program page',
      checkedAt: audit.checkedAt,
      accessMethod: 'direct-official-page' as const,
    }
    const benchmark = [page.academic.atar ? `ATAR / Rank ${page.academic.atar}` : '', page.academic.ib ? `IB ${page.academic.ib}` : ''].filter(Boolean).join('; ')
    const academicDetail = benchmark
      ? `The exact 2027 page publishes the following Australian Year 12 selection benchmark: ${benchmark}. For other international qualifications, UQ's exact program service returns a country- and qualification-specific minimum after the applicant selects both values. Meeting a displayed minimum does not guarantee admission.`
      : `The exact 2027 page does not publish one universal ATAR/IB benchmark for this route. Its program-specific academic conditions are: ${concise(page.subjectPrerequisites.rawStatement, 1800)} UQ also exposes the exact-program international qualification service; no unpublished conversion is inferred.`
    records.push({
      id: evidenceId(identity, 'academic'), ...common,
      curriculum: benchmark ? 'Australian Year 12 / International Baccalaureate / country-specific international qualification' : 'Prior tertiary qualification or route-specific qualification as published',
      field: 'academic', status: 'verified-applicable',
      detail: `${warning ? `${warning} ` : ''}${academicDetail}`,
      rawStatement: `${page.academic.rawStatement} ${page.subjectPrerequisites.rawStatement}`.trim(),
      sourceUrl: page.academic.internationalApiUrl || identity.programUrl,
      sourceName: page.academic.internationalApiUrl ? 'UQ exact official 2027 program page and its official international qualification requirement service' : 'UQ exact official 2027 program page',
      confidence: 0.99,
      note: 'Australian benchmark values and international qualification conversions are kept distinct. The adapter never treats a minimum as an offer guarantee or substitutes an institution average.',
    })
    records.push({
      id: evidenceId(identity, 'subjects'), ...common,
      field: 'subject-prerequisites',
      status: page.subjectPrerequisites.status === 'published' ? 'verified-applicable' : 'official-not-published',
      detail: page.subjectPrerequisites.status === 'published' ? concise(page.subjectPrerequisites.rawStatement) : 'The exact international Prerequisites section is present but publishes no prerequisite text.',
      rawStatement: page.subjectPrerequisites.rawStatement,
      sourceUrl: identity.programUrl,
      sourceName: 'UQ exact official 2027 program page - international Prerequisites section',
      confidence: 0.99,
      note: 'The international section is isolated from domestic, related-program and navigation content. Recommended knowledge and future-edition changes remain in the original wording.',
    })
    records.push({
      id: evidenceId(identity, 'language'), ...common,
      field: 'language', status: 'verified-applicable',
      detail: concise(page.language.rawStatement), rawStatement: page.language.rawStatement,
      sourceUrl: identity.programUrl,
      sourceName: 'UQ exact official 2027 program page - international English language requirements section',
      confidence: 0.99,
      note: 'Program-specific scores and accepted tests are preserved from the exact page; no institution-wide default overrides a higher program requirement.',
    })
    records.push({
      id: evidenceId(identity, 'selection'), ...common,
      field: 'portfolio-interview', status: interpretation ? 'verified-applicable' : 'official-not-published',
      detail: interpretation || 'The exact international Entry requirements section does not publish an audition, portfolio, interview, admission test or other supplemental selection submission for this application route.',
      rawStatement: interpretation ? page.subjectPrerequisites.rawStatement : 'Exact international Entry requirements section reviewed; no direct-entry supplemental selection requirement was published.',
      sourceUrl: identity.programUrl,
      sourceName: 'UQ exact official 2027 program page - international Entry requirements section',
      confidence: interpretation ? 0.99 : 0.97,
      note: interpretation ? 'This requirement was surfaced automatically and then manually classified against the exact program wording.' : 'Absence is based on the scoped international entry section, not a whole-page keyword search.',
    })
    records.push({
      id: evidenceId(identity, 'rounds'), ...common,
      field: 'application-rounds', status: 'verified-applicable',
      detail: `${warning ? `${warning} ` : ''}${concise(page.applicationRounds.rawStatement)} ${concise(page.applicationRoute.rawStatement, 1200)}`,
      rawStatement: `${page.applicationRounds.rawStatement} ${page.applicationRoute.rawStatement}`,
      sourceUrl: identity.programUrl,
      sourceName: 'UQ exact official 2027 program page - international How to apply and Important dates sections',
      confidence: 0.99,
      note: 'The exact program rule is retained because UQ publishes material exceptions for dental, veterinary, music, nursing, law, psychology and Honours routes. International and domestic dates are not conflated.',
    })
  }

  const coverage = await importRequirementReconciliation({
    schoolId,
    records,
    unresolved: [],
    catalogProgramCount: identities.length,
    applicableProgramCount: identities.length,
    notApplicableProgramCount: 0,
    requiredFields,
    checkedAt: audit.checkedAt,
    methodology: 'All 157 exact official UQ 2027 international undergraduate pages were parsed from the existing local evidence cache. Extraction is restricted to international Entry requirements and How to apply sections. Every selection and availability candidate was manually classified; generic navigation and domestic panels are excluded. The official exact-program qualification API endpoint is preserved rather than inventing country conversions.',
    note: 'Complete: 157/157 UQ programs have five reconciled application-field slots (785/785). This includes exact English scores, prerequisites, program-specific date exceptions and manually reviewed UCAT/MMI/Casper/audition/interview conditions. Two new combined programs retain a prominent CRICOS/open-application approval warning and must not be treated as currently open until UQ updates their pages.',
  }, requirementPath)
  process.stdout.write(`UQ requirements ${coverage.status}: ${coverage.evidenceCount}/${identities.length * requiredFields.length} field slots; unresolved ${coverage.unresolvedCount}.\n`)
}

await main()
