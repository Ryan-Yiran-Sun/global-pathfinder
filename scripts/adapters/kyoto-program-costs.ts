import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importCostReconciliation } from '../lib/cost-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
const root=process.cwd()
const schoolId='catalog-japan-1'
const expectedCount=22
const sourceUrl='https://www.kyoto-u.ac.jp/en/current/how-to/tuition/tuition-and-fees'
const checkedAt=currentHongKongDate()
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId)
  const catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error(`Kyoto University: complete ${expectedCount}-programme catalog required.`)
  const records:ProgramCostEvidence[]=identities.map(identity=>({
    id:`cost-kyoto-${hash(identity.canonicalProgramKey||identity.programUrl)}`,
    schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,
    audience:'both',status:'verified-fixed',currency:'JPY',min:535800,max:535800,academicYear:'Current official fee table checked 2026-07-30',period:'year',standardStudyLoad:'One full academic year of undergraduate study',
    feeBasis:'The current official university-wide table publishes undergraduate tuition of JPY 535,800 per year, JPY 267,900 per half year, a one-time admission fee of JPY 282,000 and an entrance examination fee of JPY 17,000.',
    rawStatement:'Undergraduate students: tuition per year 535,800; tuition per half year 267,900; admission fee 282,000; entrance examination fee 17,000.',
    sourceUrl,sourceName:'Kyoto University official Tuition and fees table',checkedAt,accessMethod:'direct-official-page',confidence:.999,nextReviewAt:'2027-04-01',
    note:'The official Undergraduate students row contains no faculty or department exception. Annual tuition is mapped to every exact bachelor direction; the one-time admission fee and application examination fee remain separately visible in feeBasis and are not added to annual tuition.'
  }))
  await importCostReconciliation({schoolId,records,unresolved:[],catalogProgramCount:identities.length,excludedCount:0,checkedAt,methodology:'Mapped the official university-wide Undergraduate students fee row to all 22 exact bachelor directions only after the central faculty/department denominator reconciled to zero unresolved entries. The two catalog-level route exclusions are outside the 22-program fee denominator.',note:'22/22 exact undergraduate fee states closed; 0 unresolved; no faculty exception is published in the official undergraduate fee row.'},resolve(root,'src/data/program-cost-evidence.verified.json'))
  process.stdout.write('Kyoto University: 22 exact fee states complete; 0 unresolved.\n')
}

await main()
