import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type IdentitySnapshot = { records: UndergraduateProgramIdentity[]; catalogs?: ProgramCatalogCoverage[] }
type AuditRecord = {
  officialName: string
  programUrl: string
  evidencePath: string
  requirementsSection: { status: 'published' | 'official-not-published'; rawStatement: string }
  academic: { status: 'published' | 'official-not-published'; atar?: number; rawStatement: string }
  subjects: { status: 'published' | 'official-not-published'; rawStatement: string }
  language: { status: 'published' | 'official-not-published'; rawStatement: string }
  selection: { status: 'candidate' | 'not-detected'; snippets: string[] }
  rounds: { status: 'candidate' | 'route-level'; snippets: string[] }
}
type Audit = {
  checkedAt: string
  academicYear: string
  expectedCurrentProgramCount: number
  excludedCatalogRows: number
  counts: { unresolvedPages: number }
  records: AuditRecord[]
}
type Route = {
  checkedAt: string
  academicYear: string
  sourceUrl: string
  sourceName: string
  statements: Record<'route' | 'academic' | 'language' | 'rounds', { detail: string; rawStatement: string }>
}

const root = process.cwd()
const schoolId = 'qut'
const identityPath = resolve(root, 'src/data/program-identities.verified.json')
const requirementPath = resolve(root, 'src/data/program-requirement-evidence.verified.json')
const auditPath = resolve(root, 'docs/requirement-evidence/qut/2026-27-exact-program-field-audit.json')
const routePath = resolve(root, 'docs/requirement-evidence/qut/2026-27-international-route.json')
const fields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']
const canonical = (value: string) => {
  const url = new URL(value)
  if (url.hostname === 'www.qut.edu.au') url.protocol = 'https:'
  url.hash = ''
  url.search = ''
  return url.toString().replace(/\/$/, '')
}
const key = (identity: UndergraduateProgramIdentity) => canonical(identity.canonicalProgramKey || identity.programUrl)
const evidenceId = (identity: UndergraduateProgramIdentity, field: string) => `requirement-qut-${createHash('sha1').update(key(identity)).digest('hex').slice(0, 12)}-${field}`
const concise = (value: string, max = 3600) => value.length <= max ? value : `${value.slice(0, max).trim()}...`
const standardEnglishSummary = (raw: string) => {
  const score = (test: string) => raw.match(new RegExp(`${test}[\\s\\S]{0,350}?Overall \\| ([0-9.]+)`, 'i'))?.[1]
  const ielts = score('IELTS Academic')
  const pte = score('PTE Academic')
  const toefl = score('TOEFL iBT')
  const cambridge = score('Cambridge C1 Advanced')
  return [ielts ? `IELTS Academic overall ${ielts}` : '', pte ? `PTE Academic overall ${pte}` : '', toefl ? `TOEFL iBT overall ${toefl}` : '', cambridge ? `Cambridge C1 Advanced overall ${cambridge}` : ''].filter(Boolean).join('; ')
}
const supervisorPrograms = (name: string) => /Bachelor of Business \(Honours\)|Bachelor of Information Technology \(Honours\)|Bachelor of Mathematics \(Honours\)|Bachelor of Science \(Honours\)/.test(name)
const advancedSciencePrograms = (name: string) => /^Bachelor of Science Advanced \(Honours\) \(/.test(name)
const nursingPrograms = new Set(['Bachelor of Nursing', 'Bachelor of Nursing/Bachelor of Behavioural Science (Psychology)'])
const selectionDetail = (page: AuditRecord) => {
  if (page.officialName === 'Bachelor of Behavioural Science (Honours Psychology)') return 'Selection is competitive and ranked by the GPA across the specified APAC-accredited second- and third-year psychology units. The exact page also requires the listed unit grades, advanced statistics, and APS comparability certification for overseas psychology qualifications; meeting the minimum criteria does not guarantee a place.'
  if (page.officialName === 'Bachelor of Creative Arts (Acting)') return 'Selection is based on a successful competitive audition rather than ATAR. Applicants apply through QTAC, submit through Acceptd, and provide a profile photo, a resume of no more than two pages, monologue/address-to-camera video, and duologue/address-to-camera video. Passing the audition does not itself guarantee an offer because offers are ordered by audition score.'
  if (page.selection.status === 'candidate' && supervisorPrograms(page.officialName)) return 'The exact Honours entry requirements require both a suitable honours topic and a proposed honours supervisor in addition to the published prior-degree/GPA conditions. Places remain subject to supervisor, infrastructure and resource availability.'
  if (nursingPrograms.has(page.officialName)) return 'The exact page publishes an additional English-medium schooling route condition: applicants relying on that route must have completed at least six years of primary and secondary education taught and assessed solely in English, including at least two years between grades 7 and 12, in one of the listed countries. This is an admission condition, not an interview or portfolio.'
  if (page.officialName === 'Bachelor of Podiatry - Graduate Entry') return 'The exact international application-date section requires a complete application by the course-specific deadline and explicitly includes supporting documentation, referee reports and English-language results in the materials that cannot arrive late. The inspected page does not publish a guaranteed selection outcome or substitute a portfolio/interview requirement.'
  return ''
}
const academicOnlyCandidate = (page: AuditRecord) => page.selection.status === 'candidate' && advancedSciencePrograms(page.officialName)
  ? 'The detected additional-entry wording is an academic/recency eligibility rule: the applicant must be a current Year 12 student or a recent Year 12 student returning after no more than two gap years. It is preserved in the academic field and is not misclassified as an audition, interview or portfolio.'
  : ''
const dateDetail = (page: AuditRecord) => {
  if (page.officialName === 'Bachelor of Behavioural Science (Honours Psychology)') return 'The current exact page publishes: applications open 1 July; the final date to apply and provide all required supporting documentation is 30 September; outcomes are released in mid-December. The page references studies completed by semester 2, 2026; applicants must confirm the live cycle before relying on these dates.'
  if (page.officialName === 'Bachelor of Creative Arts (Acting)') return 'For the currently published 2026 audition cycle, QTAC applications and audition submissions open Tuesday 4 August 2026 and both close at 5pm Brisbane time on Tuesday 6 October 2026. QUT states that late applications or submissions are not considered and that this course cannot be deferred.'
  if (page.officialName === 'Bachelor of Podiatry - Graduate Entry') return 'The exact international section publishes applications opening 2 January and a final deadline of 21 April for the application, supporting documentation, referee reports and English results. The domestic panel separately displays 16 April; it is not substituted for the international route.'
  return ''
}

const main = async () => {
  const snapshot = JSON.parse(await readFile(identityPath, 'utf8')) as IdentitySnapshot
  const identities = snapshot.records.filter(record => record.schoolId === schoolId)
  const catalog = snapshot.catalogs?.find(record => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== identities.length || catalog.discoveredCount !== catalog.verifiedCount + catalog.excludedCount) throw new Error('QUT complete fixed-point catalog is required before field import.')
  const audit = JSON.parse(await readFile(auditPath, 'utf8')) as Audit
  const route = JSON.parse(await readFile(routePath, 'utf8')) as Route
  if (audit.expectedCurrentProgramCount !== identities.length || audit.excludedCatalogRows !== catalog.excludedCount || audit.counts.unresolvedPages !== 0 || audit.records.length !== identities.length) throw new Error('QUT complete exact-page field audit is required before field import.')
  const audited = new Map(audit.records.map(record => [canonical(record.programUrl), record]))
  const identityByUrl = new Map(identities.map(identity => [canonical(identity.programUrl), identity]))
  const records: ProgramRequirementEvidence[] = []

  for (const identity of identities) {
    const page = audited.get(canonical(identity.programUrl))
    if (!page) throw new Error(`QUT exact page missing from audit: ${identity.officialName}.`)
    const interpretation = selectionDetail(page)
    const academicClassification = academicOnlyCandidate(page)
    if (page.selection.status === 'candidate' && !interpretation && !academicClassification) throw new Error(`QUT selection candidate lacks a manual classification: ${identity.officialName}.`)
    if (page.selection.status === 'not-detected' && (interpretation || academicClassification)) throw new Error(`QUT manual candidate classification was not detected in scoped Requirements text: ${identity.officialName}.`)
    const roundException = dateDetail(page)
    if (page.rounds.status === 'candidate' !== Boolean(roundException)) throw new Error(`QUT date-candidate classification mismatch: ${identity.officialName}.`)
    const parentPage = page.requirementsSection.status === 'official-not-published'
    const cachedPage = await readFile(resolve(root, page.evidencePath), 'utf8')
    const linkedPrograms = [...new Set([...cachedPage.matchAll(/\((https?:\/\/www\.qut\.edu\.au\/courses\/bachelor-[^)#?\s]+)[^)]*\)/gi)]
      .map(match => identityByUrl.get(canonical(match[1])))
      .filter((record): record is UndergraduateProgramIdentity => Boolean(record))
      .filter(record => canonical(record.programUrl) !== canonical(identity.programUrl))
      .map(record => `${record.officialName} (${canonical(record.programUrl)})`))]
    const branchNote = linkedPrograms.length ? ` The page links these exact current course identities for separate field-level checking: ${linkedPrograms.slice(0, 20).join('; ')}${linkedPrograms.length > 20 ? '; additional linked identities remain on the official page' : ''}.` : ''
    const common = {
      schoolId,
      officialName: identity.officialName,
      programUrl: canonical(identity.programUrl),
      canonicalProgramKey: key(identity),
      audience: 'international' as const,
      academicYear: audit.academicYear,
      checkedAt: audit.checkedAt,
      accessMethod: 'read-only-render-of-official-page' as const,
    }
    const academicDetail = parentPage
      ? `This exact parent/choice page does not publish an independent academic threshold. No child-major threshold or institution average is assigned to the parent.${branchNote}`
      : page.academic.atar !== undefined
        ? `The exact page displays an Australian Year 12 ATAR/selection-rank threshold of ${page.academic.atar}. International applicants use the exact course country/qualification selector or individual assessment; this Australian value is not asserted as a universal international conversion. Meeting a threshold does not guarantee admission.${academicClassification ? ` ${academicClassification}` : ''}`
        : `${concise(page.academic.rawStatement)}${academicClassification ? ` ${academicClassification}` : ''}`
    records.push({
      id: evidenceId(identity, 'academic'), ...common,
      curriculum: page.academic.atar !== undefined ? 'Australian Year 12 / country-specific international qualification' : 'Route-specific prior qualification or international qualification',
      field: 'academic', status: parentPage ? 'official-not-published' : 'verified-applicable',
      detail: academicDetail, rawStatement: page.academic.rawStatement,
      sourceUrl: canonical(identity.programUrl), sourceName: 'QUT exact official current international course page - Requirements / Entry requirements',
      confidence: parentPage ? 0.97 : 0.99,
      note: parentPage ? 'This closes the exact parent-page field without inventing a threshold. Linked majors and combined awards retain their own exact records.' : 'Australian thresholds, prior-degree conditions and international qualification assessment remain distinct; no offer probability is inferred.',
    })
    records.push({
      id: evidenceId(identity, 'subjects'), ...common,
      field: 'subject-prerequisites', status: page.subjects.status === 'published' ? 'verified-applicable' : 'official-not-published',
      detail: page.subjects.status === 'published' ? concise(page.subjects.rawStatement) : `The exact current page publishes no independent assumed-knowledge or subject-prerequisite section.${branchNote}`,
      rawStatement: page.subjects.rawStatement,
      sourceUrl: canonical(identity.programUrl), sourceName: 'QUT exact official current international course page - scoped prerequisites / assumed knowledge',
      confidence: page.subjects.status === 'published' ? 0.99 : 0.97,
      note: 'Formal prerequisites, assumed knowledge and bridging advice are preserved as different concepts. Parent pages do not inherit one child major condition.',
    })
    const englishSummary = standardEnglishSummary(page.language.rawStatement)
    records.push({
      id: evidenceId(identity, 'language'), ...common,
      field: 'language', status: page.language.status === 'published' ? 'verified-applicable' : 'official-not-published',
      detail: page.language.status === 'published' ? `${englishSummary ? `${englishSummary}. ` : ''}${concise(page.language.rawStatement)}` : `The exact current parent/choice page publishes no independent English score table.${branchNote}`,
      rawStatement: page.language.rawStatement,
      sourceUrl: canonical(identity.programUrl), sourceName: 'QUT exact official current international course page - English language requirements',
      confidence: page.language.status === 'published' ? 0.99 : 0.97,
      note: page.language.status === 'published' ? 'The longest scoped official English section is retained, including higher nursing, allied-health and regulated-course scores where published.' : 'No generic score is substituted for an exact parent page that omits a score table.',
    })
    const parentSelection = page.officialName === 'Bachelor of Creative Arts'
      ? 'The parent choice page states that the Acting major requires an audition and links its exact course page. It does not publish a uniform audition requirement for all Creative Arts majors, so Acting is not used as the default for the parent or other majors.'
      : `The exact page does not publish a portfolio, audition, interview or other uniform supplemental selection requirement for this identity.${branchNote}`
    records.push({
      id: evidenceId(identity, 'selection'), ...common,
      field: 'portfolio-interview', status: interpretation ? 'verified-applicable' : 'official-not-published',
      detail: interpretation || academicClassification || parentSelection,
      rawStatement: interpretation ? concise(page.requirementsSection.rawStatement) : academicClassification || 'Scoped exact Requirements section reviewed; no direct supplemental selection submission was published.',
      sourceUrl: canonical(identity.programUrl), sourceName: 'QUT exact official current international course page - scoped Requirements section',
      confidence: interpretation ? 0.99 : 0.97,
      note: interpretation ? 'Candidate surfaced by the scoped parser and manually classified. Career portfolios, testimonials and global navigation were excluded.' : academicClassification ? 'Additional-entry wording is retained in the academic field rather than mislabeled as a portfolio/interview.' : 'Absence is based on the scoped exact Requirements section or explicit parent-page non-publication.',
    })
    records.push({
      id: evidenceId(identity, 'rounds'), ...common,
      field: 'application-rounds', status: 'verified-applicable',
      detail: roundException || `${route.statements.rounds.detail} Exact course exceptions take precedence; this page publishes no separate course-specific closing date in its scoped Requirements section.`,
      rawStatement: roundException ? concise(page.requirementsSection.rawStatement) : route.statements.rounds.rawStatement,
      sourceUrl: roundException ? canonical(identity.programUrl) : route.sourceUrl,
      sourceName: roundException ? 'QUT exact official current international course page - course-specific application dates' : route.sourceName,
      confidence: 0.99,
      note: roundException ? 'Course-specific dates override the route-level apply-as-soon-as-possible guidance. Domestic and international panels are not conflated.' : 'QUT does not publish one universal coursework deadline. Scholarship and academic-calendar dates are never promoted to application deadlines.',
    })
  }

  const coverage = await importRequirementReconciliation({
    schoolId,
    records,
    unresolved: [],
    catalogProgramCount: identities.length,
    applicableProgramCount: identities.length,
    notApplicableProgramCount: 0,
    requiredFields: fields,
    checkedAt: audit.checkedAt,
    methodology: 'All current QUT fixed-point catalog identities were joined to their cached exact international course pages. Five fields are closed per identity. Requirements and repeated audience sections are parsed by heading boundaries; the longest exact English score table is retained. All selection/date candidates are manually classified, parent pages never inherit one child threshold, and scholarship, career-portfolio, testimonial and navigation text are excluded.',
    note: `Complete: ${identities.length}/${identities.length} current exact QUT course identities have all five application-field slots (${records.length}/${identities.length * fields.length}). This includes course-specific Acting, Psychology Honours and Podiatry dates; audition, supervisor/topic, nursing language-route and merit-selection conditions; higher regulated-course English scores; and explicit parent-page non-publication without averages. The upstream fixed-point catalog separately retains ${catalog.excludedCount} retired, invalid or alias URLs as exclusions.`,
  }, requirementPath)
  process.stdout.write(`QUT requirements ${coverage.status}: ${records.length}/${identities.length * fields.length} field slots; ${catalog.excludedCount} catalog exclusions; unresolved ${coverage.unresolvedCount}.\n`)
}

await main()
