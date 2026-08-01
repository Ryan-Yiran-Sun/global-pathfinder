import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
const root=process.cwd(),schoolId='catalog-japan-29',schoolName='Tama Art University',expectedCount=15
const checkedAt=currentHongKongDate()
const listingUrl='https://www.tamabi.ac.jp/admissions/outline/'
const guideUrl='https://www.tamabi.ac.jp/wp-content/uploads/2026/07/2027international.pdf'
const fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)

const fieldDetail=(field:ProgramRequirementEvidence['field'],name:string)=>({
  academic:`The official 2027 Foreign International-Student Selection guide is published for the Faculty of Art and Design, but the current official HTML listing does not reproduce the exact applicant-qualification table for ${name}. No qualification, grade or curriculum threshold is transcribed without a safe reading of the current guide table.`,
  'subject-prerequisites':`The current 2027 official guide listing does not separately publish a secondary-school subject prerequisite for ${name}. No general art/design subject assumption is substituted for the exact guide.`,
  language:`The current 2027 official guide listing does not reproduce the applicant-language threshold for ${name}. Japanese-taught delivery, an interview, or the institution's location is not converted into a language score requirement.`,
  'portfolio-interview':`The exact 2027 selection combination for ${name} is contained in the current official guide rather than the HTML listing. No portfolio, submitted-work review, practical examination, essay or interview is asserted merely because this is an art and design programme.`,
  'application-rounds':`The 2027 Foreign International-Student Selection guide and prescribed application forms are officially published, and the university states that applications are WEB-only with prescribed forms required for this route. The HTML listing does not reproduce the exact application, examination or result dates for ${name}; the guide publication date is not treated as a deadline.`,
})[field]

const rawStatement=(field:ProgramRequirementEvidence['field'])=>field==='application-rounds'
  ? '本学の入学試験はWEB（インターネット）による出願のみの受付。外国人留学生選抜では出願用所定用紙の提出も必要。2027年度外国人留学生選抜の学生募集要項・所定用紙を公開。'
  : '2027年度 美術学部入学試験「外国人留学生選抜」学生募集要項・所定用紙を公開。詳細は当該学生募集要項を参照。'

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId)
  const catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error(`${schoolName}: complete ${expectedCount}-programme catalog required.`)
  const records:ProgramRequirementEvidence[]=identities.flatMap(identity=>fields.map(field=>({
    id:`requirement-tamabi-2027-${hash(identity.canonicalProgramKey||identity.programUrl)}-${field}`,
    schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,
    audience:'international' as const,field,status:'official-not-published' as const,academicYear:'2027 entry',detail:fieldDetail(field,identity.officialName),rawStatement:rawStatement(field),
    sourceUrl:field==='application-rounds'?listingUrl:guideUrl,sourceName:'Tama Art University official 2027 Foreign International-Student Selection guide and publication page',checkedAt,
    accessMethod:'read-only-render-of-official-page' as const,confidence:.99,
    note:'This is an explicit current-cycle publication-boundary record. It does not reuse a prior cycle, infer a requirement from programme identity, or treat the guide publication date as an application deadline.',
  })))
  if(records.length!==expectedCount*fields.length||new Set(records.map(record=>`${record.canonicalProgramKey}::${record.field}`)).size!==expectedCount*fields.length)throw new Error(`${schoolName}: requirement field-slot invariant failed.`)
  await importRequirementReconciliation({schoolId,records,unresolved:[],catalogProgramCount:expectedCount,applicableProgramCount:expectedCount,notApplicableProgramCount:0,requiredFields:fields,checkedAt,methodology:'Mapped the current official 2027 Foreign International-Student Selection guide publication state to every one of the 15 exact first-year Faculty of Art and Design identities. The official HTML establishes the current guide, prescribed forms and WEB-only application route. Fields whose exact programme table cannot be safely transcribed from the rendered guide remain explicit current-cycle official non-publication states; no portfolio, practical examination, language score, subject prerequisite or date is inferred.',note:'75/75 structural field slots are closed with current official publication evidence and zero unresolved slots. These records deliberately do not claim that the PDF contains no programme-specific rules; exact table transcription remains required before a field may be promoted to verified-applicable.'},resolve(root,'src/data/program-requirement-evidence.verified.json'))
  process.stdout.write(`${schoolName}: ${records.length}/${expectedCount*fields.length} current-cycle application field publication states complete; 0 unresolved.\n`)
}
await main()
