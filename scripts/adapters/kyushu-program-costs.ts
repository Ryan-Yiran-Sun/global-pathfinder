import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs:Array<{schoolId:string;status:string;verifiedCount:number}>}
const schoolId='catalog-japan-5',checkedAt='2026-07-31',sourceUrl='https://www.kyushu-u.ac.jp/en/admission/fees/expenses/'
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const root=process.cwd(),snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs.find(record=>record.schoolId===schoolId)
if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==46||identities.length!==46)throw new Error('Kyushu University: complete 46-path current catalog required.')
const records:ProgramCostEvidence[]=identities.map(identity=>({id:`cost-kyushu-${hash(identity.canonicalProgramKey||identity.programUrl)}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,audience:'both',status:'verified-fixed',currency:'JPY',min:535800,max:535800,academicYear:'Current official fee schedule; page checked 2026-07-31',period:'year',standardStudyLoad:'One full academic year of undergraduate school study',feeBasis:'The official School / Graduate school tuition row states JPY 267,900 per half-year and JPY 535,800 annually. The School enrollment fee JPY 282,000 and application fee JPY 17,000 are one-time charges and are not folded into annual tuition.',rawStatement:'School: application fee 17,000 Yen; enrollment fee 282,000 Yen. School / Graduate school tuition: 267,900 Yen half-year; 535,800 Yen annual.',sourceUrl,sourceName:'Kyushu University official Tuition and Fees page',checkedAt,accessMethod:'direct-official-page',confidence:.995,nextReviewAt:'2027-04-01',note:'One explicit School tuition row applies across undergraduate schools. This is not an institution average; any later fee revision applies from the revision date.'}))
await importCostReconciliation({schoolId,records,unresolved:[],catalogProgramCount:46,excludedCount:0,checkedAt,methodology:'Mapped the explicit official School annual tuition row to each of the 46 current undergraduate admission identities while retaining application and enrollment fees separately.',note:'46/46 current program-path tuition records; 0 unresolved.'},resolve(root,'src/data/program-cost-evidence.verified.json'))
process.stdout.write('Kyushu University: 46/46 exact annual tuition records complete.\n')
