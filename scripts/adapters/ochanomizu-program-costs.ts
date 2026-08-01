import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importCostReconciliation } from '../lib/cost-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
const root=process.cwd(),schoolId='catalog-japan-20',schoolName='Ochanomizu University',expectedCount=14
const sourceUrl='https://www.ocha.ac.jp/news/d018091.html',checkedAt=currentHongKongDate()
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error(`${schoolName}: complete ${expectedCount}-department catalog required.`)
  const records:ProgramCostEvidence[]=identities.map(identity=>({
    id:`cost-ochanomizu-${hash(identity.canonicalProgramKey||identity.programUrl)}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,
    audience:'both',status:'verified-indicative',currency:'JPY',min:642960,max:642960,academicYear:'Proposed tuition for undergraduate entrants from April 2027; final decision scheduled by end of October 2026',period:'year',standardStudyLoad:'One full academic year of undergraduate study',
    feeBasis:'The university official July 2026 notice proposes annual undergraduate tuition of JPY 642,960 for entrants from April 2027, replacing JPY 535,800. The notice states that a final decision is planned by the end of October 2026. Admission and examination fees are not proposed to change.',
    rawStatement:'Effective April 2027 and thereafter, Undergraduate (Bachelor’s Program) Entrants: Current 535,800 yen → Revised 642,960 yen; final decision planned by the end of October 2026; admission and examination fees will remain unchanged.',
    sourceUrl,sourceName:'Ochanomizu University official proposed 2027 tuition-revision notice',checkedAt,accessMethod:'direct-official-page',confidence:.995,nextReviewAt:'2026-11-05',
    note:'This is deliberately stored as official indicative evidence, not a final fixed fee. The official notice applies to all bachelor entrants and publishes no department exception. Refresh immediately after the university announces the final decision.'
  }))
  await importCostReconciliation({schoolId,records,unresolved:[],catalogProgramCount:expectedCount,excludedCount:0,checkedAt,methodology:'Mapped the university-wide proposed 2027 bachelor tuition to all 14 current first-year departments only after the current denominator closed. Preserved the proposal/final-decision boundary rather than presenting JPY 642,960 as final.',note:'14/14 exact department fee publication states closed as official indicative; 0 unresolved. Final 2027 tuition requires the university decision scheduled by end of October 2026.'},resolve(root,'src/data/program-cost-evidence.verified.json'))
  process.stdout.write(`${schoolName}: ${records.length} exact indicative 2027 fee states complete; 0 unresolved.\n`)
}
await main()
