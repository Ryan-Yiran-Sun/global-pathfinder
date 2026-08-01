import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importCostReconciliation } from '../lib/cost-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
const root=process.cwd(),schoolId='catalog-japan-15',schoolName='International Christian University',expectedCount=31,checkedAt=currentHongKongDate()
const sourceUrl='https://www.icu.ac.jp/en/admissions/tuition/'
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error(`${schoolName}: complete ${expectedCount}-major catalog required.`)
  const records:ProgramCostEvidence[]=identities.map(identity=>({
    id:`cost-icu-${hash(identity.canonicalProgramKey||identity.programUrl)}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,audience:'both',status:'verified-variable',currency:'JPY',min:1521000,max:1599000,academicYear:'AY2026 entrant schedule through AY2029',period:'year',standardStudyLoad:'College of Liberal Arts regular student, one academic year',feeBasis:'For students entering in AY2026, ICU publishes tuition plus facilities fees of JPY 1,521,000 in AY2026, JPY 1,557,000 in AY2027, JPY 1,578,000 in AY2028 and JPY 1,599,000 in AY2029. The separate one-time matriculation fee is JPY 300,000.',rawStatement:'For Entrance in AY2026, College of Liberal Arts: AY2026 per year tuition 1,167,000 yen + facilities 354,000 yen = 1,521,000 yen; AY2027 1,557,000 yen; AY2028 1,578,000 yen; AY2029 1,599,000 yen. Regular Student matriculation fee: 300,000 yen.',sourceUrl,sourceName:'International Christian University official Tuition and Fees (Undergraduate) schedule',checkedAt,accessMethod:'direct-official-page',confidence:.998,nextReviewAt:'2027-04-01',note:'ICU states that undergraduate students do not choose a major before enrollment and declare it before the third year. These 31 catalog identities are majors within the same College of Liberal Arts fee class, so the staged official undergraduate schedule applies to each. The min/max preserve the printed annual schedule and are not an inferred price range.'
  }))
  await importCostReconciliation({schoolId,records,unresolved:[],catalogProgramCount:expectedCount,excludedCount:0,checkedAt,methodology:'Mapped ICU’s official College of Liberal Arts AY2026 entrant fee schedule to all 31 exact majors because ICU explicitly states that majors are declared only after enrollment. Preserved each printed annual amount in the evidence statement and kept the one-time matriculation fee separate.',note:'31/31 exact ICU majors have the official staged undergraduate tuition and facilities-fee schedule; no major-specific surcharge is invented.'},resolve(root,'src/data/program-cost-evidence.verified.json'))
  process.stdout.write(`${schoolName}: ${records.length}/${identities.length} exact major fee records complete.\n`)
}
await main()
