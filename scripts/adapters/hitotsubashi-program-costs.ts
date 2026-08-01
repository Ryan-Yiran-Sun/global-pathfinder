import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importCostReconciliation } from '../lib/cost-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
const root=process.cwd(),schoolId='catalog-japan-11',schoolName='Hitotsubashi University',expectedCount=5
const sourceUrl='https://juken.hit-u.ac.jp/admission/info/campuslife/fee.html'
const checkedAt=currentHongKongDate()
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId)
  const catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error(`${schoolName}: complete ${expectedCount}-faculty catalog required.`)
  const records:ProgramCostEvidence[]=identities.map(identity=>({
    id:`cost-hitotsubashi-${hash(identity.canonicalProgramKey||identity.programUrl)}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,
    audience:'both',status:'verified-fixed',currency:'JPY',min:642960,max:642960,academicYear:'Current official undergraduate fee table checked 2026-07-30',period:'year',standardStudyLoad:'One full academic year of undergraduate study',
    feeBasis:'The official undergraduate admissions fee table publishes tuition of JPY 642,960 per year, split into JPY 321,480 for each semester, plus a one-time admission fee of JPY 282,000. The published first-year total is JPY 924,960.',
    rawStatement:'Undergraduate admission fee 282,000 yen; annual tuition 642,960 yen; first semester 321,480 yen; second semester 321,480 yen; total 924,960 yen.',
    sourceUrl,sourceName:'Hitotsubashi University official undergraduate admission and tuition fee table',checkedAt,accessMethod:'direct-official-page',confidence:.999,nextReviewAt:'2027-04-01',
    note:'The official table applies to undergraduate students and publishes no faculty exception. Annual tuition is mapped only after the five-faculty applicant denominator closed. The one-time admission fee remains separately stated and is not added to recurring annual tuition.'
  }))
  await importCostReconciliation({schoolId,records,unresolved:[],catalogProgramCount:expectedCount,excludedCount:0,checkedAt,methodology:'Mapped the official university-wide undergraduate fee row to all five exact first-year faculty choices after the current faculty denominator closed with zero unresolved.',note:'5/5 exact undergraduate fee states closed; 0 unresolved; no faculty-level tuition exception is published in the official undergraduate table.'},resolve(root,'src/data/program-cost-evidence.verified.json'))
  process.stdout.write(`${schoolName}: ${records.length} exact fee states complete; 0 unresolved.\n`)
}

await main()
