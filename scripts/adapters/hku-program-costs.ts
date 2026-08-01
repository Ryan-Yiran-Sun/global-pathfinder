import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs:Array<{schoolId:string;status:string;verifiedCount:number}>}
const root=process.cwd(),schoolId='hku',expectedCount=136,checkedAt='2026-07-31'
const sourceUrl='https://admissions.hku.hk/fees-and-scholarships/fees'
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs.find(record=>record.schoolId===schoolId)
if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error('HKU: complete 136-identity current catalog required.')

const collaborative=(identity:UndergraduateProgramIdentity)=>!/admissions\.hku\.hk\/programmes\/undergraduate-programmes\//.test(identity.programUrl)||/Cambridge Joint Recruitment Scheme/i.test(identity.officialName)
const selfFinanced=(identity:UndergraduateProgramIdentity)=>/Self-financed Programme/i.test(identity.officialName)
const stem=(identity:UndergraduateProgramIdentity)=>{
  const value=`${identity.officialName} ${identity.programUrl}`.toLowerCase()
  return /(engineering|biomedical|medicine|medical|dental|dentistry|pharmacy|nursing|chinese medicine|bachelor of science|science master class|computing and data science|statistical decision sciences|innovation and technology|applied artificial intelligence|financial technology|global health and development)/.test(value)
}
const records:ProgramCostEvidence[]=identities.map(identity=>{
  const key=identity.canonicalProgramKey||identity.programUrl
  if(collaborative(identity)||selfFinanced(identity))return {id:`cost-hku-${hash(key)}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:key,audience:'international',status:'official-not-published',academicYear:'2026-27 cohort',period:'year',feeBasis:'HKU central fee page publishes standard non-local STEM and non-STEM faculty fees, but does not establish the full multi-institution or self-financed fee schedule for this exact identity.',rawStatement:'The central fee page lists HKD224,000 for non-local non-STEM faculties and HKD249,000 inclusive of STEM Fee for non-local STEM faculties and schools.',sourceUrl,sourceName:'HKU official undergraduate fees page',checkedAt,accessMethod:'direct-official-page',confidence:.995,note:'No partner-university year, self-financed programme or multi-campus charge is inferred from the standard HKU faculty fee.'}
  const isStem=stem(identity),amount=isStem?249000:224000
  return {id:`cost-hku-${hash(key)}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:key,audience:'international',status:'verified-fixed',currency:'HKD',min:amount,max:amount,academicYear:'2026-27 cohort',period:'year',standardStudyLoad:'One academic year of full-time undergraduate study at HKU',feeBasis:isStem?'Official non-local annual tuition inclusive of the STEM Fee for Dentistry, Engineering, Medicine and Science, and the named STEM schools; the page explicitly includes the STEM-related Arts/Engineering double degree.':'Official non-local annual tuition for Architecture, Arts, Business and Economics, Education, Law, Social Sciences and the School of Future Media.',rawStatement:isStem?'HKD249,000 annual tuition fees (inclusive of STEM Fee) for non-local students admitted to the STEM faculties and schools.':'HKD224,000 annual tuition fees for non-local students admitted to non-STEM faculties.',sourceUrl,sourceName:'HKU official undergraduate fees page',checkedAt,accessMethod:'direct-official-page',confidence:.995,nextReviewAt:'2027-04-01',note:'Mapped from HKU’s explicit faculty/school fee categories, not from an institution average. Living and accommodation costs remain separate.'}
})
await importCostReconciliation({schoolId,records,unresolved:[],catalogProgramCount:expectedCount,excludedCount:0,checkedAt,methodology:'Mapped each complete-catalog identity to the explicit 2026-27 non-local STEM or non-STEM faculty fee. Collaborative and self-financed identities retain an explicit official-not-published state because the central page does not prove their entire exact fee schedule.',note:`${records.filter(record=>record.status==='verified-fixed').length} exact annual tuition records and ${records.filter(record=>record.status==='official-not-published').length} explicit programme-specific publication boundaries; 0 unresolved.`},resolve(root,'src/data/program-cost-evidence.verified.json'))
process.stdout.write(`HKU: ${records.length}/${expectedCount} exact fee states complete.\n`)
