import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importCostReconciliation } from '../lib/cost-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
const root=process.cwd()
const schoolId='catalog-japan-0'
const expectedCount=111
const sourceUrl='https://www.u-tokyo.ac.jp/en/prospective-students/tuition_fees.html'
const checkedAt=currentHongKongDate()
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId)
  const catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error(`The University of Tokyo: complete ${expectedCount}-programme catalog required.`)
  const records:ProgramCostEvidence[]=identities.map(identity=>({
    id:`cost-utokyo-${hash(identity.canonicalProgramKey||identity.programUrl)}`,
    schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,
    audience:'both',status:'verified-fixed',currency:'JPY',min:642960,max:642960,academicYear:'2026 payment schedule / current entrant rate',period:'year',standardStudyLoad:'One full academic year of undergraduate study',
    feeBasis:'The current official university-wide table publishes undergraduate tuition of JPY 642,960 per year and a one-time admission fee of JPY 282,000. The separate JPY 535,800 row is explicitly limited to students enrolled in or before 2024 and is not used for new applicants.',
    rawStatement:'Undergraduate: admission fee ¥282,000; tuition fee (annual) ¥642,960; for those who enrolled in or before 2024 ¥535,800.',
    sourceUrl,sourceName:'The University of Tokyo official Admission Fee and Tuition page',checkedAt,accessMethod:'direct-official-page',confidence:.999,nextReviewAt:'2027-04-01',
    note:'The official table applies to the undergraduate student category without faculty or program exceptions. The current new-entrant annual rate is mapped to every exact Senior Division bachelor direction; the one-time admission fee remains visible in feeBasis and is not added to annual tuition.'
  }))
  await importCostReconciliation({schoolId,records,unresolved:[],catalogProgramCount:identities.length,excludedCount:0,checkedAt,methodology:'Mapped the current official university-wide Undergraduate fee row to all 111 exact bachelor directions after reconciling the complete catalog. Preserved the one-time admission fee separately and excluded the legacy pre-2025 entrant rate from current applicant estimates.',note:'111/111 exact undergraduate fee states closed; 0 unresolved; no faculty exception is published in the official Undergraduate row.'},resolve(root,'src/data/program-cost-evidence.verified.json'))
  process.stdout.write('The University of Tokyo: 111 exact fee states complete; 0 unresolved.\n')
}

await main()
