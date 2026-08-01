import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importCostReconciliation } from '../lib/cost-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
const root=process.cwd(),schoolId='catalog-japan-2',schoolName='Osaka University',expectedCount=50
const sourceUrl='https://www.osaka-u.ac.jp/ja/campus/tuition/tuition_info'
const checkedAt=currentHongKongDate()
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId)
  const catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error(`${schoolName}: complete ${expectedCount}-programme catalog required.`)
  const records:ProgramCostEvidence[]=identities.map(identity=>({
    id:`cost-osaka-${hash(identity.canonicalProgramKey||identity.programUrl)}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,
    audience:'both',status:'verified-fixed',currency:'JPY',min:535800,max:535800,academicYear:'Current official fee table checked 2026-07-30',period:'year',standardStudyLoad:'One full academic year of undergraduate study',
    feeBasis:'The current official university-wide table publishes undergraduate tuition of JPY 535,800 per year and JPY 267,900 per half year, with a one-time admission fee of JPY 282,000 and an entrance examination fee of JPY 17,000.',
    rawStatement:'Undergraduate: annual tuition 535,800 yen; half-year tuition 267,900 yen; admission fee 282,000 yen; examination fee 17,000 yen.',
    sourceUrl,sourceName:'The University of Osaka official Tuition and admission fees table',checkedAt,accessMethod:'direct-official-page',confidence:.999,nextReviewAt:'2027-04-01',
    note:'The official undergraduate row publishes no school, department or degree-duration exception. Annual tuition is mapped to all 50 exact first-year entry directions only after catalog reconciliation; admission and examination charges remain separately stated and are not added to annual tuition. The page warns that a revised tuition applies from the revision date.'
  }))
  await importCostReconciliation({schoolId,records,unresolved:[],catalogProgramCount:expectedCount,excludedCount:0,checkedAt,methodology:'Mapped the university-wide official undergraduate fee row to all 50 exact first-year entry directions after the 2027 admissions denominator closed with zero unresolved. No later-year Engineering course or admissions route exclusion enters the fee denominator.',note:'50/50 exact undergraduate fee states closed; 0 unresolved; no programme-specific tuition exception is published in the official undergraduate fee row.'},resolve(root,'src/data/program-cost-evidence.verified.json'))
  process.stdout.write(`${schoolName}: ${records.length} exact fee states complete; 0 unresolved.\n`)
}

await main()
