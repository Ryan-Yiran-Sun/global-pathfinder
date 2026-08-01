import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs:Array<{schoolId:string;status:string;verifiedCount:number}>}
const schoolId='catalog-japan-3',checkedAt='2026-07-31',sourceUrl='https://www.tohoku.ac.jp/en/admissions/tuition_fees.html'
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const main=async()=>{
  const root=process.cwd()
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==25||identities.length!==25)throw new Error('Tohoku: complete 25-program current catalog required.')
  const records:ProgramCostEvidence[]=identities.map(identity=>({
    id:`cost-tohoku-${hash(identity.canonicalProgramKey||identity.programUrl)}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,audience:'both',status:'verified-fixed',currency:'JPY',min:535800,max:535800,academicYear:'Current official fee schedule checked 2026-07-30',period:'year',standardStudyLoad:'One full academic year of undergraduate study',feeBasis:'University-wide undergraduate tuition JPY 535,800 per year. The one-time admission fee is JPY 282,000 and the undergraduate application fee is JPY 17,000; neither is folded into the annual tuition field.',rawStatement:'Undergraduate: Application Fee 17,000 yen; Admission Fee 282,000 yen; Tuition 535,800 yen (per year).',sourceUrl,sourceName:'Tohoku University official Fees & Expenses page',checkedAt,accessMethod:'direct-official-page',confidence:.995,nextReviewAt:'2027-04-01',note:'The official table states one undergraduate tuition rate rather than faculty-specific tuition. It is therefore mapped to every exact undergraduate identity without inventing a programme average. Mandatory insurance is separately published and is not included in annual tuition.'
  }))
  await importCostReconciliation({schoolId,records,unresolved:[],catalogProgramCount:28,excludedCount:3,checkedAt,methodology:'Mapped the explicit university-wide Undergraduate row on the official fee table to all 25 current reconciled undergraduate identities; preserved application and admission fees in the fee basis instead of adding them to annual tuition. Three ended FGL intake identities are explicit exclusions in the 28-row catalog denominator.',note:'25 current exact undergraduate fee records + 3 ended FGL exclusions; 0 unresolved.'},resolve(root,'src/data/program-cost-evidence.verified.json'))
  process.stdout.write('Tohoku: 25/25 current exact annual tuition records complete; 0 unresolved.\n')
}
await main()
