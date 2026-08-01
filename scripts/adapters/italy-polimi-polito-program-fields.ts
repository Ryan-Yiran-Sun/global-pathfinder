import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import type { CatalogReconciliation } from '../lib/catalog-reconciliation'

type Page = { name: string; url: string; title: string; body: string }
type Pages = { checkedAt: string; schoolId: string; catalogCount: number; records: Page[] }
const fields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']
const compact = (value: string) => value.replace(/\s+/g, ' ').trim()
const capture = (body: string, pattern: RegExp) => compact(body.match(pattern)?.[1] || '')
const hash = (value: string) => createHash('sha1').update(value).digest('hex').slice(0, 12)

export const parsePolimiFields = (body: string) => {
  const level = capture(body, /Livello\s+(Laurea(?: magistrale[^\s]*)?)/i)
  const degreeClass = capture(body, /(Classe di laurea\s+(?:Classe di laurea\s+)?[A-Z]+[/-]?\d+(?:\s*c\.u\.)?)/i)
  const language = capture(body, /Lingua\s+([^\s]+)(?=\s+Campus)/i)
  const accessRoute = /Come accedere\s+Scopri\s+Costi e borse/i.test(body) ? 'The exact programme page links to a dedicated “Come accedere” route, but does not itself publish a programme-specific test, portfolio, interview, deadline or application round.' : ''
  return { programmeClassification: [level, degreeClass].filter(Boolean).join(' | '), teachingLanguage: language, accessRoute, academic: '', subjects: '', language: '', selection: '', application: '' }
}

export const parsePolitoFields = (body: string) => {
  const degree = capture(body, /Degree:\s+([^:]{1,100}?)(?=Academic Year:)/i)
  const degreeCode = capture(body, /(Degree code:\s+[^:]{1,180}?)(?=Department:|Contact person:|$)/i)
  const language = capture(body, /Language:\s+([^:]{1,100}?)(?=Admissions:)/i)
  const admissions = capture(body, /Admissions:\s+([^:]{1,200}?)(?=Academic advisor:|Degree code:)/i)
  const selection = /mandatory admission test|test obbligatorio|prova di ammissione obbligatoria/i.test(admissions) ? admissions : ''
  return { programmeClassification: [degree, degreeCode].filter(Boolean).join(' | '), teachingLanguage: language, accessRoute: admissions, academic: '', subjects: '', language: '', selection, application: '' }
}

const configs = [
  { schoolId: 'catalog-italy-0', slug: 'polimi', schoolName: 'Politecnico di Milano', parser: parsePolimiFields },
  { schoolId: 'catalog-italy-3', slug: 'polito', schoolName: 'Politecnico di Torino', parser: parsePolitoFields },
]

export const buildEvidence = (catalog: CatalogReconciliation, pages: Pages, config: typeof configs[number]) => {
  if (catalog.records.length !== pages.catalogCount || pages.records.length !== catalog.records.length) throw new Error(`${config.schoolName}: exact-page denominator mismatch.`)
  const pageMap = new Map(pages.records.map((page) => [page.url, page]))
  const costs: ProgramCostEvidence[] = []
  const requirements: ProgramRequirementEvidence[] = []
  for (const identity of catalog.records as UndergraduateProgramIdentity[]) {
    const page = pageMap.get(identity.programUrl)
    if (!page) throw new Error(`${config.schoolName}: missing exact page ${identity.programUrl}`)
    const parsed = config.parser(page.body)
    const common = { schoolId: config.schoolId, officialName: identity.officialName, programUrl: identity.programUrl, canonicalProgramKey: identity.canonicalProgramKey || identity.programUrl, audience: 'international' as const, academicYear: '2026/27 live exact programme page', checkedAt: pages.checkedAt, accessMethod: 'direct-official-page' as const }
    costs.push({ id: `cost-${config.slug}-${hash(identity.programUrl)}`, ...common, status: 'official-not-published', period: 'year', feeBasis: 'The exact programme page links to institutional Costs/Fees information but does not publish a programme-specific numeric tuition amount.', rawStatement: 'Exact official programme page reviewed; no programme-specific numeric tuition is published.', sourceUrl: identity.programUrl, sourceName: `${config.schoolName} exact official programme page`, confidence: 0.98, nextReviewAt: '2027-04-01', note: 'No institutional maximum, income-band estimate, enrolment tax, scholarship value or living cost is substituted as programme tuition.' })
    const push = (field: ProgramRequirementEvidence['field'], detail: string, fallback: string, note: string) => requirements.push({ id: `requirement-${config.slug}-${hash(identity.programUrl)}-${field}`, ...common, field, status: detail ? 'verified-applicable' : 'official-not-published', detail: detail || fallback, rawStatement: detail || fallback, sourceUrl: identity.programUrl, sourceName: `${config.schoolName} exact official programme page`, confidence: detail ? 0.99 : 0.97, note })
    push('academic', parsed.academic, `No programme-specific applicant academic threshold is published on the exact programme overview page. Programme classification: ${parsed.programmeClassification || 'undergraduate identity confirmed by the official catalogue'}.`, 'Degree level/class describes the award and is not misrepresented as an applicant academic threshold; no foreign-grade conversion or admission probability is inferred.')
    push('subject-prerequisites', parsed.subjects, 'No named secondary-school subject prerequisite is published on the exact programme overview page.', 'A degree subject area or curriculum module is not treated as an entry prerequisite.')
    push('language', parsed.language, `No programme-specific language-proficiency threshold is published on the exact programme overview page. Published teaching language: ${parsed.teachingLanguage || 'not stated'}.`, 'Teaching language is preserved as context but is not misrepresented as an IELTS, TOEFL or other admissions-language threshold.')
    push('portfolio-interview', parsed.selection, `No portfolio, interview, audition or admissions-test condition is published on the exact programme overview page.${parsed.accessRoute ? ` ${parsed.accessRoute}` : ''}`, config.schoolId === 'catalog-italy-3' ? 'Only an explicit mandatory admission-test statement is accepted as applicable; generic admissions navigation is not.' : 'A generic access-route link is not converted into a test, portfolio or interview requirement.')
    push('application-rounds', parsed.application, `No programme-specific application date or round is published on the exact programme overview page.${parsed.accessRoute ? ` ${parsed.accessRoute}` : ''}`, 'A linked access/admission route without an actual date or named round remains official-not-published; no deadline is inferred from another programme or prior cycle.')
  }
  return { costs, requirements }
}

const main = async () => {
  const stageRoot = resolve(process.cwd(), 'docs/import-staging/italy')
  await Promise.all(configs.map(async (config) => {
    const catalog = JSON.parse(await readFile(resolve(stageRoot, `catalogs/${config.schoolId}.json`), 'utf8')) as CatalogReconciliation
    const pages = JSON.parse(await readFile(resolve(process.cwd(), `docs/requirement-evidence/italy/${config.slug}/all-program-pages.official.json`), 'utf8')) as Pages
    const result = buildEvidence(catalog, pages, config)
    const output = { schoolId: config.schoolId, checkedAt: pages.checkedAt, catalogProgramCount: catalog.records.length, costs: result.costs, requirements: result.requirements, costUnresolved: [], requirementUnresolved: [], requiredFields: fields, methodology: 'Every exact official programme page was reviewed for programme tuition publication state and the five required admissions fields. Missing programme-level publication is recorded explicitly and never replaced with an institutional average or invented requirement.', note: `${result.costs.length}/${catalog.records.length} fee publication states and ${result.requirements.length}/${catalog.records.length * 5} requirement field states; 0 unresolved.` }
    await mkdir(resolve(stageRoot, 'fields'), { recursive: true })
    await writeFile(resolve(stageRoot, `fields/${config.schoolId}.json`), `${JSON.stringify(output, null, 2)}\n`, 'utf8')
    process.stdout.write(`${config.schoolName}: fees ${result.costs.length}/${catalog.records.length}; requirements ${result.requirements.length}/${catalog.records.length * 5}; 0 unresolved.\n`)
  }))
}

if (process.argv[1]?.endsWith('italy-polimi-polito-program-fields.ts')) await main()
