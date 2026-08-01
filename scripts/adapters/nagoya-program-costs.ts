import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs:Array<{schoolId:string;status:string;verifiedCount:number}>}
const root=process.cwd(),schoolId='catalog-japan-4',expectedCount=16,checkedAt='2026-07-31'
const sourceUrl='https://en.nagoya-u.ac.jp/admissions/financial/tuition-fees/'
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs.find(record=>record.schoolId===schoolId)
if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error('Nagoya University: complete 16-program catalog required.')
const records:ProgramCostEvidence[]=identities.map(identity=>({
  id:`cost-nagoya-${hash(identity.canonicalProgramKey||identity.programUrl)}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,
  audience:'both',status:'verified-fixed',currency:'JPY',min:535800,max:535800,academicYear:'Current official tuition schedule checked 2026-07-31',period:'year',standardStudyLoad:'One full undergraduate academic year',
  feeBasis:'Nagoya University’s official tuition table publishes JPY 267,900 per semester for undergraduate students, equal to JPY 535,800 for two semesters. The table is explicitly student-category-wide rather than faculty- or programme-specific.',
  rawStatement:'Undergraduate students: ¥267,900 per semester.',sourceUrl,sourceName:'Nagoya University official Tuition fees page',checkedAt,accessMethod:'direct-official-page',confidence:.998,nextReviewAt:'2027-04-01',
  note:'The university-wide undergraduate rate is mapped to every exact Japanese-taught school and G30 programme identity. It is not an institutional average. One-time admission/application charges are not added because this source row publishes recurring tuition only.'
}))
await importCostReconciliation({schoolId,records,unresolved:[],catalogProgramCount:expectedCount,excludedCount:0,checkedAt,methodology:'Mapped the explicit official undergraduate per-semester tuition row to all 16 current applicant identities and annualised exactly as two published semesters.',note:'16/16 exact recurring tuition records; 0 unresolved.'},resolve(root,'src/data/program-cost-evidence.verified.json'))
process.stdout.write('Nagoya University: 16/16 exact annual tuition records complete.\n')
