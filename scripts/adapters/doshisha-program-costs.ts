import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importCostReconciliation } from '../lib/cost-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
type FeeRule={match:(name:string)=>boolean;total:number;tuition:number;enrichment:number;associationFees:number;label:string;laterYears:string;note?:string}

const root=process.cwd(),schoolId='catalog-japan-27',schoolName='Doshisha University',expectedCount=34
const sourceUrl='https://www.doshisha.ac.jp/admissions_undergrad/procedure/payment/index.html',checkedAt=currentHongKongDate()
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const faculty=(name:string)=>name.split(' ')[0]
const isFaculty=(value:string)=>(name:string)=>faculty(name)===value

const rules:FeeRule[]=[
  {match:isFaculty('神学部'),total:1196000,tuition:824000,enrichment:170000,associationFees:2000,label:'Faculty of Theology',laterYears:'Years 2–4: tuition JPY 1,024,000 plus education-enrichment fee JPY 170,000 and the same annual academic-association fee.'},
  {match:name=>name==='文学部 英文学科',total:1203000,tuition:824000,enrichment:170000,associationFees:9000,label:'Faculty of Letters, Department of English',laterYears:'Years 2–4: tuition JPY 1,024,000 plus education-enrichment fee JPY 170,000, academic-association fee JPY 5,000 and parent-association fee JPY 4,000.'},
  {match:name=>['文学部 哲学科','文学部 美学芸術学科','文学部 文化史学科'].includes(name),total:1202000,tuition:824000,enrichment:170000,associationFees:8000,label:'Faculty of Letters, Philosophy / Aesthetics and Art Theory / Cultural History',laterYears:'Years 2–4: tuition JPY 1,024,000 plus education-enrichment fee JPY 170,000, academic-association fee JPY 4,000 and parent-association fee JPY 4,000.'},
  {match:name=>name==='文学部 国文学科',total:1204000,tuition:824000,enrichment:170000,associationFees:10000,label:'Faculty of Letters, Department of Japanese Literature',laterYears:'Years 2–4: tuition JPY 1,024,000 plus education-enrichment fee JPY 170,000, academic-association fees JPY 6,000 and parent-association fee JPY 4,000.'},
  {match:isFaculty('社会学部'),total:1203000,tuition:824000,enrichment:170000,associationFees:9000,label:'Faculty of Social Studies',laterYears:'Years 2–4: tuition JPY 1,024,000 plus education-enrichment fee JPY 170,000, academic-association fee JPY 5,000 and parent-association fee JPY 4,000.'},
  {match:isFaculty('法学部'),total:1202000,tuition:824000,enrichment:170000,associationFees:8000,label:'Faculty of Law',laterYears:'Years 2–4: tuition JPY 1,024,000 plus education-enrichment fee JPY 170,000 and academic-association fee JPY 8,000.'},
  {match:isFaculty('経済学部'),total:1203500,tuition:824000,enrichment:170000,associationFees:9500,label:'Faculty of Economics',laterYears:'Years 2–4: tuition JPY 1,024,000 plus education-enrichment fee JPY 170,000, academic-association fee JPY 4,500 and parent-association fee JPY 5,000.'},
  {match:isFaculty('商学部'),total:1204000,tuition:824000,enrichment:170000,associationFees:10000,label:'Faculty of Commerce',laterYears:'Years 2–4: tuition JPY 1,024,000 plus education-enrichment fee JPY 170,000, academic-association fee JPY 5,000 and parent-association fee JPY 5,000.'},
  {match:isFaculty('政策学部'),total:1201000,tuition:824000,enrichment:170000,associationFees:7000,label:'Faculty of Policy Studies',laterYears:'Years 2–4: tuition JPY 1,024,000 plus education-enrichment fee JPY 170,000 and academic-association fee JPY 7,000.'},
  {match:isFaculty('文化情報学部'),total:1325000,tuition:941000,enrichment:182000,associationFees:2000,label:'Faculty of Culture and Information Science',laterYears:'Years 2–4: tuition JPY 1,141,000 plus education-enrichment fee JPY 182,000 and academic-association fee JPY 2,000.'},
  {match:name=>faculty(name)==='理工学部'&&!name.includes('数理システム学科'),total:1808000,tuition:1351000,enrichment:255000,associationFees:2000,label:'Faculty of Science and Engineering except Mathematical Sciences',laterYears:'Years 2–4: tuition JPY 1,551,000 plus education-enrichment fee JPY 255,000 and academic-association fee JPY 2,000.'},
  {match:name=>name==='理工学部 数理システム学科',total:1731000,tuition:1274000,enrichment:255000,associationFees:2000,label:'Faculty of Science and Engineering, Department of Mathematical Sciences',laterYears:'Years 2–4: tuition JPY 1,474,000 plus education-enrichment fee JPY 255,000 and academic-association fee JPY 2,000.'},
  {match:isFaculty('生命医科学部'),total:1815000,tuition:1351000,enrichment:255000,associationFees:9000,label:'Faculty of Life and Medical Sciences',laterYears:'Years 2–4: tuition JPY 1,551,000 plus education-enrichment fee JPY 255,000, academic-association fee JPY 2,000 and parent/teacher liaison fee JPY 7,000.'},
  {match:isFaculty('スポーツ健康科学部'),total:1364000,tuition:974000,enrichment:182000,associationFees:8000,label:'Faculty of Health and Sports Science',laterYears:'Years 2–4: tuition JPY 1,174,000 plus education-enrichment fee JPY 182,000, academic-association fee JPY 3,000 and parent/teacher liaison fee JPY 5,000.'},
  {match:isFaculty('心理学部'),total:1392000,tuition:993000,enrichment:190000,associationFees:9000,label:'Faculty of Psychology',laterYears:'Years 2–4: tuition JPY 1,193,000 plus education-enrichment fee JPY 190,000, academic-association fee JPY 3,000 and parent/teacher liaison fee JPY 6,000.'},
  {match:isFaculty('グローバル・コミュニケーション学部'),total:1338000,tuition:943000,enrichment:190000,associationFees:5000,label:'Faculty of Global Communications',laterYears:'Years 2–4: tuition JPY 1,143,000 plus education-enrichment fee JPY 190,000 and academic-association fee JPY 5,000.',note:'The official university table explicitly states that Study Abroad costs are additionally required for the Faculty of Global Communications. No amount is added because the cited fee table does not publish that separate cost.'},
  {match:isFaculty('グローバル地域文化学部'),total:1199000,tuition:824000,enrichment:170000,associationFees:5000,label:'Faculty of Global and Regional Studies',laterYears:'Years 2–4: tuition JPY 1,024,000 plus education-enrichment fee JPY 170,000 and academic-association fee JPY 5,000.'},
]

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error(`${schoolName}: complete ${expectedCount}-department catalog required.`)
  const records:ProgramCostEvidence[]=identities.map(identity=>{
    const matches=rules.filter(rule=>rule.match(identity.officialName))
    if(matches.length!==1)throw new Error(`${identity.officialName}: expected one fee rule, received ${matches.length}.`)
    const rule=matches[0]
    return {
      id:`cost-doshisha-${hash(identity.canonicalProgramKey||identity.programUrl)}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,
      audience:'both',status:'verified-fixed',currency:'JPY',min:rule.total,max:rule.total,academicYear:'2027 entry',period:'year',standardStudyLoad:'First year of full-time undergraduate study',
      feeBasis:`First-year total for ${rule.label}: admission fee JPY 200,000 + annual tuition JPY ${rule.tuition.toLocaleString('en-US')} + education-enrichment fee JPY ${rule.enrichment.toLocaleString('en-US')} + published association fees JPY ${rule.associationFees.toLocaleString('en-US')} = JPY ${rule.total.toLocaleString('en-US')}. ${rule.laterYears}`,
      rawStatement:`2027年度入学生 学生納付金: ${rule.label}; 第1年次合計 ${rule.total.toLocaleString('en-US')}円; 入学金 200,000円; 授業料 ${rule.tuition.toLocaleString('en-US')}円; 教育充実費 ${rule.enrichment.toLocaleString('en-US')}円; 諸会費 ${rule.associationFees.toLocaleString('en-US')}円.`,
      sourceUrl,sourceName:'Doshisha University official 2027 first-year student payment table',checkedAt,accessMethod:'direct-official-page',confidence:.998,nextReviewAt:'2027-04-01',
      note:`The amount is the official first-year total and includes the one-time JPY 200,000 admission fee. Tuition and education-enrichment fees are split between spring and autumn. Annual association fees continue, and fourth-year alumni-association fees may also apply. ${rule.note||''}`.trim(),
    }
  })
  await importCostReconciliation({schoolId,records,unresolved:[],catalogProgramCount:expectedCount,excludedCount:0,checkedAt,methodology:'Mapped every one of the 34 reconciled department identities to exactly one row in the university official 2027 entrant payment table. Preserved department-level exceptions within Letters and Science and Engineering, first-year versus later-year composition, annual association fees, and the unpriced Global Communications Study Abroad caveat.',note:'34/34 exact undergraduate department fee states closed from the official 2027 entrant table; 0 unresolved. Values are first-year totals, not institution averages or tuition-only figures.'},resolve(root,'src/data/program-cost-evidence.verified.json'))
  process.stdout.write(`${schoolName}: ${records.length} exact 2027 first-year fee records complete; 0 unresolved.\n`)
}
await main()
