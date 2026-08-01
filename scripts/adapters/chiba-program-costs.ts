import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importCostReconciliation } from '../lib/cost-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
const root=process.cwd(),schoolId='catalog-japan-24',schoolName='Chiba University',expectedCount=41,checkedAt=currentHongKongDate()
const sourceUrl='https://www.chiba-u.ac.jp/international/isd/en/living/tution.html'
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error(`${schoolName}: complete ${expectedCount}-programme catalog required.`)
  const records:ProgramCostEvidence[]=identities.map(identity=>({
    id:`cost-chiba-${hash(identity.canonicalProgramKey||identity.programUrl)}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,audience:'both',status:'verified-fixed',currency:'JPY',min:642960,max:642960,academicYear:'Current schedule for undergraduate students admitted in or after April 2020',period:'year',standardStudyLoad:'One full undergraduate academic year',feeBasis:'Chiba University’s official undergraduate fee table publishes recurring tuition of JPY 642,960 per year. The separately published one-time admission fee is JPY 282,000 and the entrance-examination fee is JPY 17,000; neither is included in recurring annual tuition.',rawStatement:'undergraduate students — year — tuition 642,960 yen; admission 282,000 yen; entrance exam 17,000 yen. If tuition, admission or entrance examination fees are revised, the new price applies from the time of revision.',sourceUrl,sourceName:'Chiba University International Support Desk official tuition, admission and entrance examination fee table',checkedAt,accessMethod:'direct-official-page',confidence:.998,nextReviewAt:'2027-04-01',note:'The official table explicitly applies this amount to undergraduate students rather than to one faculty or a sample programme. Every exact undergraduate identity is therefore mapped to the same published recurring tuition while admission and examination fees remain separately disclosed. Any later official revision applies from its effective date.'
  }))
  await importCostReconciliation({schoolId,records,unresolved:[],catalogProgramCount:expectedCount,excludedCount:0,checkedAt,methodology:'Mapped the official Chiba University undergraduate-student fee class to all 41 exact undergraduate programme identities. Recurring annual tuition, one-time admission fee and entrance-examination fee remain separate; no living-cost estimate or institution average is inserted.',note:'41/41 exact undergraduate identities have the current official undergraduate fee class and revision warning.'},resolve(root,'src/data/program-cost-evidence.verified.json'))
  process.stdout.write(`${schoolName}: ${records.length}/${identities.length} exact undergraduate fee records complete.\n`)
}
await main()
