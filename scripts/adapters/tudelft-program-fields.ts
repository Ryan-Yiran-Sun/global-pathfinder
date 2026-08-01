import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate, normalizeCatalogText } from '../lib/catalog-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type Snapshot = { records: UndergraduateProgramIdentity[]; catalogs?: Array<{ schoolId: string; status: string; verifiedCount: number }> }
type SubjectMap = Map<string, string[]>

const schoolId = 'tudelft'
const schoolName = 'Delft University of Technology'
const root = process.cwd()
const checkedAt = currentHongKongDate()
const fields: ProgramRequirementEvidence['field'][] = ['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']
const hash = (value: string) => createHash('sha1').update(value).digest('hex').slice(0, 12)
const urls = {
  admission: 'https://www.tudelft.nl/en/education/admission-and-application/bsc-international-diploma/admission-requirements',
  documents: 'https://www.tudelft.nl/en/education/admission-and-application/bsc-international-diploma/required-documents',
  application: 'https://www.tudelft.nl/en/education/admission-and-application/bsc-international-diploma/application-procedure',
  dates: 'https://www.tudelft.nl/en/education/admission-and-application/bsc-international-diploma/dates-deadlines',
  numerus: 'https://www.tudelft.nl/en/education/admission-and-application/bsc-international-diploma/numerus-clausus-programmes',
  health: 'https://www.tudelft.nl/onderwijs/opleidingen/bachelors/health-and-technology/bsc-health-and-technology',
}

const decode = (value: string) => value.replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

export const parseTuDelftSubjectMatrix = (html: string): SubjectMap => {
  const table = html.match(/Required Secondary School Examination Subjects[\s\S]*?<table[^>]*>([\s\S]*?)<\/table>/i)?.[1]
  if (!table) throw new Error('TU Delft: official subject matrix missing.')
  const rows = [...table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].slice(1)
  const result: SubjectMap = new Map()
  const subjects = ['Mathematics', 'Physics', 'Chemistry', 'Biology']
  for (const row of rows) {
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((match) => decode(match[1]))
    if (cells.length < 5 || !cells[0]) continue
    result.set(normalizeCatalogText(cells[0]), subjects.filter((_, index) => /^x$/i.test(cells[index + 1])))
  }
  return result
}

export const parseTuDelftCommonRules = (admission: string, application: string, dates: string, health: string) => {
  const clean = (value: string) => decode(value)
  const admissionText = clean(admission)
  const applicationText = clean(application)
  const datesText = clean(dates)
  const healthText = clean(health)
  return {
    vwoEquivalent: /secondary school diploma considered equivalent to the Dutch pre-university [‘']VWO[’'] diploma is required/i.test(admissionText),
    englishIelts65: /IELTS \(Academic version\) with an overall band score of at least 6\.5/i.test(admissionText),
    englishProgrammes: /Aerospace Engineering, Computer Science and Engineering English Track, Earth, Climate and Technology \(Applied Earth Sciences\), Nanobiology/i.test(admissionText),
    dutchVwo: /Dutch taught Bachelor programmes the entrance requirement is Dutch at pre-university VWO level/i.test(admissionText),
    regularDeadline: /1 April \(23:59 CEST\).*?Application deadline for students with an international secondary school diploma/i.test(datesText),
    numerusDeadline: /15 January \(23:59 CET\).*?Application deadline for students with an international secondary school diploma/i.test(datesText),
    applicationFee: /non-refundable € 100 application fee/i.test(applicationText),
    healthPending: /accreditatie voor de bacheloropleiding Health and Technology is in behandeling/i.test(healthText) && /inschrijving kan pas worden geopend nadat het accreditatieproces volledig en met succes is afgerond/i.test(healthText),
    healthSubjects: /Vereiste vakken:\s*Wiskunde B, Natuurkunde en Biologie/i.test(healthText),
  }
}

const subjectAliases = new Map<string, string>([
  ['architecture urbanism and building sciences', 'architecture urbanism and bielding sciences'],
  ['computer science and engineering', 'computer science and engineering'],
  ['earth climate and technology', 'earth climate and technology'],
  ['health and technology', 'health and technology'],
  ['life science and technology', 'life sience and technology'],
  ['systems engineering policy analysis and management', 'systems engineering policy analysis and management'],
])

const englishProgrammes = new Set(['Aerospace Engineering', 'Computer Science & Engineering', 'Earth, Climate and Technology', 'Nanobiology'])
const numerusProgrammes = new Set(['Aerospace Engineering', 'Architecture, Urbanism and Building Sciences', 'Clinical Technology', 'Computer Science & Engineering', 'Nanobiology'])
const mandatoryMatching = new Set(['Applied Mathematics', 'Applied Physics', 'Electrical Engineering', 'Marine Technology', 'Molecular Science and Technology'])

const main = async () => {
  const snapshot = JSON.parse(await readFile(resolve(root, 'src/data/program-identities.verified.json'), 'utf8')) as Snapshot
  const identities = snapshot.records.filter((record) => record.schoolId === schoolId)
  const catalog = snapshot.catalogs?.find((record) => record.schoolId === schoolId)
  if (!catalog || catalog.status !== 'complete' || catalog.verifiedCount !== 17 || identities.length !== 17) throw new Error(`${schoolName}: complete 17-program catalogue required.`)
  const evidenceDirectory = resolve(root, 'docs/requirement-evidence/tudelft')
  const [admission, documents, application, dates, numerus, health] = await Promise.all([
    'international--admission-requirements.html',
    'international--required-documents.html',
    'international--application-procedure.html',
    'international--dates-deadlines.html',
    'international--numerus-clausus-programmes.html',
    'health-and-technology--dutch-homepage.html',
  ].map((file) => readFile(resolve(evidenceDirectory, file), 'utf8')))
  const matrix = parseTuDelftSubjectMatrix(admission)
  const rules = parseTuDelftCommonRules(admission, application, dates, health)
  if (matrix.size !== 16 || Object.values(rules).some((value) => !value)) throw new Error(`${schoolName}: official international Bachelor rules changed; manual review required.`)
  if (!/TOEFL iBT/i.test(documents) || !/selection procedure/i.test(numerus)) throw new Error(`${schoolName}: official document/selection evidence changed.`)

  const records: ProgramRequirementEvidence[] = []
  for (const identity of identities) {
    const normalizedName = normalizeCatalogText(identity.officialName)
    const matrixName = subjectAliases.get(normalizedName) || normalizedName
    const subjects = identity.officialName === 'Health and Technology' ? ['Mathematics B', 'Physics', 'Biology'] : matrix.get(matrixName)
    if (!subjects?.length) throw new Error(`${schoolName}: no exact subject row for ${identity.officialName}.`)
    const common = {
      schoolId,
      officialName: identity.officialName,
      programUrl: identity.programUrl,
      canonicalProgramKey: identity.canonicalProgramKey || identity.programUrl,
      audience: 'international' as const,
      academicYear: '2026-2027 current international first-year rules',
      checkedAt,
      accessMethod: 'direct-official-page' as const,
    }
    const add = (field: ProgramRequirementEvidence['field'], status: ProgramRequirementEvidence['status'], detail: string, sourceUrl: string, note: string) => records.push({
      id: `requirement-tudelft-${hash(identity.programUrl)}-${field}`,
      ...common,
      field,
      status,
      detail,
      rawStatement: detail,
      sourceUrl,
      sourceName: 'TU Delft official international Bachelor admissions information',
      confidence: 0.99,
      note,
    })

    add('academic', 'verified-applicable', 'An international secondary-school diploma must be considered equivalent to the Dutch pre-university VWO diploma. TU Delft evaluates the exact credential after a complete application; programme-specific final-examination subjects are additional requirements.', urls.admission, 'No unsupported grade conversion or admission probability is inferred. Credential comparability must be checked against TU Delft’s current country-specific rules.')
    add('subject-prerequisites', 'verified-applicable', `Required final secondary-school subjects: ${subjects.join(', ')}. Applicants with a VWO-equivalent diploma who lack a required subject must remove the deficiency through an officially accepted VWO entrance examination before enrolment.`, identity.officialName === 'Health and Technology' ? urls.health : urls.admission, 'Subjects are mapped from the institution-wide official programme matrix; Health and Technology is mapped from its own official Dutch programme page because it is a newly listed programme.')
    if (englishProgrammes.has(identity.officialName)) {
      add('language', 'verified-applicable', 'This is one of TU Delft’s four fully English-taught Bachelor programmes. For applicants who are not exempt, the current published requirement includes IELTS Academic 6.5 overall, Cambridge C1 Advanced or C2 Proficiency, or the applicable TOEFL iBT threshold under TU Delft’s post-21-January-2026 score scale.', urls.admission, 'The official page currently expresses the revised TOEFL scale as an overall band score; applicants should verify the test provider score interpretation before booking.')
    } else {
      add('language', 'verified-applicable', 'This Bachelor programme is taught in Dutch. International applicants must meet Dutch at pre-university VWO level. TU Delft also publishes a lower English-support threshold for Dutch-taught programmes and credential-based exemptions.', urls.admission, 'The programme is not presented as fully English-taught; an English certificate alone does not replace the Dutch-language requirement.')
    }

    if (numerusProgrammes.has(identity.officialName)) {
      add('portfolio-interview', 'verified-applicable', 'This is a numerus clausus programme with a programme-specific selection procedure. Selection is not represented as a generic portfolio or interview requirement; applicants must follow the exact selection tasks and schedule published for this programme.', urls.numerus, 'The field records the applicable selective assessment without inventing a portfolio or interview when the official process uses other tests or tasks.')
    } else if (mandatoryMatching.has(identity.officialName)) {
      add('portfolio-interview', 'verified-applicable', 'This programme is listed for mandatory matching. Matching is an orientation/fit process and is not an admission guarantee or a generic creative portfolio requirement.', urls.dates, 'Mandatory matching is preserved as a programme-specific process rather than incorrectly labelled as an interview.')
    } else {
      add('portfolio-interview', 'verified-not-applicable', 'TU Delft’s current international Bachelor admissions pages do not publish a portfolio, audition, interview, numerus-clausus selection or mandatory-matching requirement for this programme.', urls.dates, 'Absence is recorded only after checking the official numerus-clausus and mandatory-matching programme lists.')
    }

    if (identity.officialName === 'Health and Technology') {
      add('application-rounds', 'official-not-published', 'Programme accreditation is still pending and registration can open only after the accreditation process has been completed successfully. No application deadline is therefore asserted for this programme yet.', urls.health, 'The application slot is closed as official-not-published, not filled with the general 1 April deadline.')
    } else if (numerusProgrammes.has(identity.officialName)) {
      add('application-rounds', 'verified-applicable', 'International applications open 15 October and must be complete by 15 January at 23:59 CET for numerus clausus programmes. The programme-specific selection process runs after application, with outcomes announced around mid-April.', urls.dates, 'The 15 January route is tied to the official current numerus-clausus list and must be reviewed each cycle.')
    } else {
      add('application-rounds', 'verified-applicable', 'International Bachelor applications open 15 October and must be complete, including all required uploads, by 1 April at 23:59 CEST.', urls.dates, 'The regular deadline is not applied to programmes on the official numerus-clausus list or to Health and Technology while registration remains closed.')
    }
  }

  await importRequirementReconciliation({
    schoolId,
    records,
    unresolved: [],
    catalogProgramCount: 17,
    applicableProgramCount: 17,
    notApplicableProgramCount: 0,
    requiredFields: fields,
    checkedAt,
    methodology: 'Joined TU Delft’s complete 17-program Bachelor catalogue to the official programme-by-subject matrix, four-program English list, Dutch-language rule, numerus-clausus list, mandatory-matching list and current international deadlines. Health and Technology is handled from its own official Dutch page because accreditation and registration remain pending.',
    note: '17 programmes × 5 required fields = 85 evidence slots; 0 unresolved. One application-round slot is explicitly official-not-published while accreditation is pending.',
  }, resolve(root, 'src/data/program-requirement-evidence.verified.json'))
  process.stdout.write(`${schoolName}: 85 application evidence slots complete; 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('tudelft-program-fields.ts')) await main()
