import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
const root=process.cwd(),schoolId='catalog-hong-kong-2',expectedCount=33,checkedAt='2026-07-31'
const feeUrl='https://www.ln.edu.hk/admissions/ug/your-future-begins-now-apply/fees-and-scholarships'
const internationalDirectoryUrl='https://www.ln.edu.hk/admissions/ug/programme?admissions-channel=overseas-and-mainland-applicants-holding-international-qualifications'
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error('Lingnan: complete 33-route current catalogue required.')
const directory=await readFile(resolve(root,'docs/catalog-evidence/hong-kong/lingnan/admissions/international-programmes.official.html'),'utf8')
const applicableUrls=new Set([...directory.matchAll(/<a class="programme-card__link" href="([^"]+)">/g)].map(match=>match[1]))
if(applicableUrls.size!==25)throw new Error(`Lingnan: international route denominator changed to ${applicableUrls.size}.`)

const feeFor=(identity:UndergraduateProgramIdentity):Pick<ProgramCostEvidence,'status'|'min'|'max'|'period'|'feeBasis'|'rawStatement'|'note'>=>{
  const name=identity.officialName
  if(/Animation and Digital Arts/.test(name))return {status:'verified-range',min:140000,max:175000,period:'year',feeBasis:'The exact identity publishes both UGC-funded and self-financed first-year entry. The official non-local fees are HKD 175,000 for UGC-funded programmes and HKD 140,000 for this self-financed programme.',rawStatement:'UGC-funded non-local: HK$175,000; Animation and Digital Arts self-financed non-local: HK$140,000 for 2026-27.',note:'The range preserves two officially published funding routes attached to this identity; it is not an estimated fluctuation.'}
  if(/Translation$/.test(name))return {status:'verified-range',min:110000,max:175000,period:'year',feeBasis:'The exact identity publishes UGC-funded first-year entry and self-financed senior-year entry. The official non-local fees are HKD 175,000 and HKD 110,000 respectively.',rawStatement:'UGC-funded non-local: HK$175,000; Translation self-financed non-local: HK$110,000 for 2026-27.',note:'Final tuition depends on the admitted entry/funding route; the two official amounts are retained rather than collapsed.'}
  if(/Business Psychology/.test(name))return {status:'verified-range',min:145000,max:175000,period:'year',feeBasis:'The exact identity publishes self-financed first-year entry and UGC-funded senior-year entry. Official fees are HKD 145,000 and HKD 175,000 for non-local students.',rawStatement:'Business Psychology self-financed: HK$145,000; UGC-funded non-local: HK$175,000 for 2026-27.',note:'The official range reflects distinct entry/funding routes on the same exact programme identity.'}
  if(/Global Economics and Banking/.test(name))return {status:'verified-range',min:160000,max:175000,period:'year',feeBasis:'The exact identity publishes self-financed first-year entry and UGC-funded senior-year entry. Official fees are HKD 160,000 and HKD 175,000.',rawStatement:'Global Economics and Banking self-financed: HK$160,000; UGC-funded non-local: HK$175,000 for 2026-27.',note:'The range is route-specific official evidence, not a school-average estimate.'}
  return {status:'verified-fixed',min:175000,max:175000,period:'year',feeBasis:'This international-applicable exact identity is UGC-funded, or its named self-financed route carries the same HKD 175,000 fee. The official 2026-27 non-local annual tuition is HKD 175,000.',rawStatement:'For non-local students, the tuition fee is HK$175,000 for the 2026-27 academic year.',note:'Tuition only. Hostel, living costs and deposits are separate.'}
}

const records:ProgramCostEvidence[]=identities.map(identity=>{
  const key=identity.canonicalProgramKey||identity.programUrl
  if(!applicableUrls.has(identity.programUrl))return {id:`cost-lingnan-${hash(key)}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:key,audience:'international',status:'not-applicable',academicYear:'2026-27 admissions catalogue',period:'variable',feeBasis:'The official international-qualifications programme filter does not include this exact Hong Kong sub-degree Senior Year identity.',rawStatement:'Absent from the official 25-programme Overseas and Mainland Applicants Holding International Qualifications filter; exact route is Applicants Holding Hong Kong Sub-Degree Qualifications.',sourceUrl:internationalDirectoryUrl,sourceName:'Lingnan official international-qualifications programme filter and exact route page',checkedAt,accessMethod:'direct-official-page',confidence:.998,nextReviewAt:'2027-02-01',note:'This closes international fee applicability explicitly; no non-local tuition is attached to a route unavailable to this audience.'}
  const fee=feeFor(identity)
  return {id:`cost-lingnan-${hash(key)}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:key,audience:'international',currency:'HKD',academicYear:'2026-27',standardStudyLoad:'Full-time undergraduate programme; annual fee unless the official table states otherwise',sourceUrl:feeUrl,sourceName:'Lingnan University official Fees and Scholarships page',checkedAt,accessMethod:'direct-official-page',confidence:.997,nextReviewAt:'2027-02-01',...fee}
})

await importCostReconciliation({schoolId,records,unresolved:[],catalogProgramCount:expectedCount,excludedCount:0,checkedAt,methodology:'Reconciled the complete 33-route catalogue against the official 25-programme international-qualifications filter. Eight local sub-degree Senior Year identities receive explicit international not-applicable states. Applicable identities use the official 2026-27 UGC or named self-financed non-local fee; identities carrying two entry/funding routes preserve the official range.',note:`${records.filter(record=>record.status==='verified-fixed').length} fixed, ${records.filter(record=>record.status==='verified-range').length} route-specific ranges, ${records.filter(record=>record.status==='not-applicable').length} international not-applicable, 0 unresolved.`},resolve(root,'src/data/program-cost-evidence.verified.json'))
process.stdout.write(`Lingnan: ${records.length}/${expectedCount} exact fee applicability states complete.\n`)
