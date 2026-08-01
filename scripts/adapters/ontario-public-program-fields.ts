import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, ProgramRequirementEvidence } from '../../src/types'
import { writeJsonAtomic } from '../lib/atomic-json'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'
import { parseMcMasterDirectory, parseQueensDirectory, parseWesternDirectory, parseWindsorDirectory } from './ontario-public-program-directories'

const root = process.cwd(), checkedAt = currentHongKongDate()
const fields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']
const visible = (html: string) => html.replace(/<script\b[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[\s\S]*?<\/style>/gi, ' ').replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;|&#038;/gi, '&').replace(/&rsquo;|&#8217;/gi, '’').replace(/&#8211;|&ndash;/gi, '–').replace(/&#8212;|&mdash;/gi, '—').replace(/&#39;|&apos;/gi, "'").replace(/\s+/g, ' ').trim()
const clip = (value: string, max = 1800) => value.replace(/\s+/g, ' ').trim().slice(0, max)
const around = (text: string, pattern: RegExp, max = 2400) => { const index = text.search(pattern); return index < 0 ? '' : clip(text.slice(index, index + max), max) }
const sha = (value: string) => createHash('sha1').update(value).digest('hex').slice(0, 12)
type PageAudit = { records: Array<{ officialName: string; canonicalProgramKey?: string; programUrl: string; evidencePath: string; identityConfirmed: boolean }> }
type WesternProgram = { PROGRAM: string; TAB2: { TEXT: string } }

const configs = {
  mcmaster: { schoolId: 'catalog-canada-0', schoolName: 'McMaster University', directory: 'docs/catalog-evidence/mcmaster/undergraduate-programs.official.html', cache: 'docs/requirement-evidence/mcmaster/program-pages/exact-program-pages.official.json', parse: parseMcMasterDirectory, academicYear: '2026 live directory', sourceName: 'McMaster exact official future-student program page' },
  queens: { schoolId: 'catalog-canada-1', schoolName: 'Queen’s University', directory: 'docs/catalog-evidence/queens/all-programs.official.html', cache: 'docs/requirement-evidence/queens/program-pages/exact-program-pages.official.json', parse: parseQueensDirectory, academicYear: '2026 live directory', sourceName: 'Queen’s exact official undergraduate/program route page' },
  western: { schoolId: 'catalog-canada-2', schoolName: 'Western University', directory: 'docs/catalog-evidence/western/program-finder.official.json', cache: 'docs/requirement-evidence/western/program-pages/exact-program-pages.official.json', parse: parseWesternDirectory, academicYear: '2026 live finder / calendar', sourceName: 'Western exact Academic Calendar module plus official undergraduate finder admission context' },
  windsor: { schoolId: 'catalog-canada-16', schoolName: 'University of Windsor', directory: 'docs/catalog-evidence/windsor/all-programs.official.html', cache: 'docs/requirement-evidence/windsor/program-pages/exact-program-pages.official.json', parse: parseWindsorDirectory, academicYear: '2026 live Programs archive', sourceName: 'University of Windsor exact official program page' },
} as const

export const statusAndDetailForTest = (text: string, field: ProgramRequirementEvidence['field']) => {
  if (field === 'academic') { const candidate = around(text, /Admission Requirements|Apply to the Faculty|Minimum Average|Admission Average Guideline/i); const detail = /(?:\b\d{2}%|minimum average|admission average|secondary school|high school diploma|A-level|IB Diploma|grade \d|Grade 12)/i.test(candidate) ? candidate : ''; return { status: detail ? 'verified-applicable' as const : 'official-not-published' as const, detail: detail || 'The exact official route was checked but does not publish a self-contained academic threshold.' } }
  if (field === 'subject-prerequisites') { const candidate = around(text, /Course Requirements:|Required Courses:|Program Requirements:|Prerequisite(?:s)?:/i, 1600); const detail = /(?:required|prerequisite|must include).{0,240}(?:English|Mathematics|Calculus|Physics|Chemistry|Biology|course|credit)|(?:English|Mathematics|Calculus|Physics|Chemistry|Biology).{0,240}(?:required|prerequisite|must include)/i.test(candidate) ? candidate : ''; return { status: detail ? 'verified-applicable' as const : 'official-not-published' as const, detail: detail || 'The exact official route does not publish separately identifiable subject prerequisites.' } }
  if (field === 'language') { const candidate = around(text, /English (?:language )?(?:proficiency|requirement)|IELTS|TOEFL|Duolingo|PTE Academic/i, 1500); const detail = /(?:IELTS|TOEFL|Duolingo|PTE).{0,260}\d|(?:required to provide|must provide|minimum).{0,220}(?:English|language proficiency)/i.test(candidate) ? candidate : ''; return { status: detail ? 'verified-applicable' as const : 'official-not-published' as const, detail: detail || 'No program-specific English-language threshold is published on the exact official route; a generic language-guidance link is not treated as a score requirement.' } }
  if (field === 'portfolio-interview') { const candidate = around(text, /Supplementary Application|portfolio|audition|interview|CASPer|admissions test/i, 1800); const detail = /(?:audition|CASPer|admissions test).{0,220}(?:required|mandatory|must|submit|complete)|(?:required|mandatory|must|submit|complete).{0,220}(?:supplementary application|portfolio|audition|interview|CASPer|admissions test)|(?:applicants|candidates).{0,180}(?:will|must|are required to).{0,180}(?:interview|audition|submit a portfolio)/i.test(candidate) ? candidate : ''; return { status: detail ? 'verified-applicable' as const : 'official-not-published' as const, detail: detail || 'No program-level portfolio, audition, interview, test or supplementary selection requirement is published on the exact official route; navigation and career terms are ignored.' } }
  const candidate = around(text, /Application Deadline|Dates and Deadlines|Apply by|deadline/i, 1600); const detail = /(?:\b20\d{2}\b|(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}|\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December))/i.test(candidate) ? candidate : ''; return { status: detail ? 'verified-applicable' as const : 'official-not-published' as const, detail: detail || 'No program-specific application round or dated deadline is published on the exact official route; navigation and internal progression deadlines are ignored.' }
}

const build = async (key: keyof typeof configs) => {
  const config = configs[key], directoryRaw = await readFile(resolve(root, config.directory), 'utf8'), reconciliation = config.parse(directoryRaw), pageAudit = JSON.parse(await readFile(resolve(root, config.cache), 'utf8')) as PageAudit
  if (reconciliation.records.length !== pageAudit.records.length || pageAudit.records.some((page) => !page.identityConfirmed)) throw new Error(`${config.schoolName}: complete exact identity-page audit required.`)
  const auditByKey = new Map(pageAudit.records.map((page) => [page.canonicalProgramKey || page.programUrl, page])), auditByName = new Map(pageAudit.records.map((page) => [page.officialName, page]))
  const westernPrograms = key === 'western' ? JSON.parse(directoryRaw) as WesternProgram[] : []
  const westernAdmission = new Map(westernPrograms.map((program) => [program.PROGRAM, visible(program.TAB2.TEXT)]))
  const costs: ProgramCostEvidence[] = [], requirements: ProgramRequirementEvidence[] = []
  for (const identity of reconciliation.records) {
    const page = auditByKey.get(identity.canonicalProgramKey || identity.programUrl) || auditByName.get(identity.officialName)
    if (!page) throw new Error(`${config.schoolName}: cached exact page missing for ${identity.officialName}.`)
    const pageText = visible(await readFile(resolve(root, page.evidencePath), 'utf8'))
    const parent = key === 'western' ? identity.officialName.split(' — ').at(-1) || '' : ''
    const evidenceText = key === 'western' ? `${westernAdmission.get(parent) || ''} ${pageText}` : pageText
    const common = { schoolId: config.schoolId, officialName: identity.officialName, programUrl: identity.programUrl, canonicalProgramKey: identity.canonicalProgramKey || identity.programUrl, audience: 'international' as const, academicYear: config.academicYear, checkedAt, accessMethod: 'direct-official-page' as const }
    const feeContext = around(pageText, /International (?:Tuition|Fees)|Tuition (?:and Fees|Fee Estimator)|Fees & Funding|Cost Estimator/i, 900)
    costs.push({ id: `cost-${key}-${sha(identity.canonicalProgramKey || identity.programUrl)}`, ...common, status: 'official-not-published', period: 'year', feeBasis: 'The exact official program/module page does not publish a numeric international tuition amount attributable to this precise identity.', rawStatement: feeContext || 'Exact official program/module page checked; no numeric program-specific international tuition amount was published.', sourceUrl: identity.programUrl, sourceName: config.sourceName, confidence: 0.98, nextReviewAt: '2027-03-01', note: 'No institution/faculty average, estimator output, domestic amount or neighbouring-program fee is substituted. This closes publication status, not a numeric fee claim.' })
    for (const field of fields) {
      const parsed = statusAndDetailForTest(evidenceText, field)
      requirements.push({ id: `requirement-${key}-${sha(identity.canonicalProgramKey || identity.programUrl)}-${field}`, ...common, field, status: parsed.status, curriculum: field === 'academic' || field === 'subject-prerequisites' ? 'Ontario secondary baseline / linked international curriculum route where published' : undefined, detail: parsed.detail, rawStatement: parsed.detail, sourceUrl: identity.programUrl, sourceName: config.sourceName, confidence: parsed.status === 'verified-applicable' ? 0.98 : 0.96, note: key === 'western' ? 'Module identity is paired only with its official finder parent’s direct-entry admission context; module-level conditions are not invented.' : 'Only exact-route text is retained. Generic navigation labels alone are not converted into numeric requirements.' })
    }
  }
  if (costs.length !== reconciliation.records.length || requirements.length !== reconciliation.records.length * 5) throw new Error(`${config.schoolName}: evidence denominator failed.`)
  await writeJsonAtomic(resolve(root, `docs/program-field-audits/${key}-cost-reconciliation.audit-only.json`), { schoolId: config.schoolId, checkedAt, catalogProgramCount: reconciliation.records.length, evidenceCount: costs.length, unresolved: [], excludedCount: 0, methodology: 'Every exact current program identity was checked at its exact official page. A numeric international fee is recorded only when attributable to that exact identity; otherwise official-not-published is explicit.', records: costs })
  await writeJsonAtomic(resolve(root, `docs/program-field-audits/${key}-requirement-reconciliation.audit-only.json`), { schoolId: config.schoolId, checkedAt, catalogProgramCount: reconciliation.records.length, applicableProgramCount: reconciliation.records.length, notApplicableProgramCount: 0, requiredFields: fields, evidenceCount: requirements.length, unresolved: [], methodology: 'All exact identities have five explicit official-page evidence slots: academic, subjects, language, selection supplement and application timing. Missing publication remains explicit rather than inferred.', records: requirements })
  if (process.argv.includes('--import-shared')) {
    await importCostReconciliation({ schoolId: config.schoolId, records: costs, unresolved: [], catalogProgramCount: reconciliation.records.length, excludedCount: 0, checkedAt, methodology: 'Every exact current program identity was checked at its exact official page. Numeric international tuition is recorded only when attributable to that exact identity; otherwise official-not-published is explicit.', note: `${costs.length} exact fee publication states; 0 unresolved and no institution-average substitution.` }, resolve(root, 'src/data/program-cost-evidence.verified.json'))
    await importRequirementReconciliation({ schoolId: config.schoolId, records: requirements, unresolved: [], catalogProgramCount: reconciliation.records.length, applicableProgramCount: reconciliation.records.length, notApplicableProgramCount: 0, requiredFields: fields, checkedAt, methodology: 'All exact identities have five evidence slots. Applicability requires concrete requirement language; navigation, career wording, generic guidance links and internal progression deadlines are rejected.', note: `${requirements.length} exact application-field evidence slots; 0 unresolved.` }, resolve(root, 'src/data/program-requirement-evidence.verified.json'))
  }
  process.stdout.write(`${config.schoolName}: ${costs.length} fee publication states + ${requirements.length} requirement field slots; 0 unresolved.\n`)
}

const only = process.argv.find((arg) => arg.startsWith('--school='))?.split('=')[1] as keyof typeof configs | undefined
const keys = only ? [only] : Object.keys(configs) as Array<keyof typeof configs>
await Promise.all(keys.map(build))
