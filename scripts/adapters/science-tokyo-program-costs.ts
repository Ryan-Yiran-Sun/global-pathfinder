import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importCostReconciliation } from '../lib/cost-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
const root=process.cwd(),schoolId='catalog-japan-7',schoolName='Institute of Science Tokyo',expectedCount=23,checkedAt=currentHongKongDate()
const scienceSource='https://www.titech.ac.jp/english/student/students/tuition/tuition'
const medicalSource='https://www.tmd.ac.jp/admissions/faculty2/8_58d20a7b6c0d9/tuition_58da013604513/'
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const medicalNames=new Set(['School of Medicine','School of Dentistry','School of Health Care Sciences — Nursing Sciences','School of Health Care Sciences — Medical Technology','Course for Oral Health Care Sciences','Course for Oral Health Engineering'])

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error(`${schoolName}: complete ${expectedCount}-programme catalog required.`)
  const medical=identities.filter(identity=>medicalNames.has(identity.officialName)),science=identities.filter(identity=>!medicalNames.has(identity.officialName))
  if(medical.length!==6||science.length!==17)throw new Error(`${schoolName}: expected 17 science/engineering and 6 medical/dental/health identities; got ${science.length}/${medical.length}.`)
  const records:ProgramCostEvidence[]=identities.map(identity=>{
    const isMedical=medicalNames.has(identity.officialName),annual=isMedical?642960:635400,semester=annual/2,sourceUrl=isMedical?medicalSource:scienceSource
    return {id:`cost-science-tokyo-${hash(identity.canonicalProgramKey||identity.programUrl)}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,audience:'both',status:'verified-fixed',currency:'JPY',min:annual,max:annual,academicYear:isMedical?'Current published schedule for April 2020 or later undergraduate entrants':'Current published schedule; page updated 2026-04-01',period:'year',standardStudyLoad:'One full undergraduate academic year',feeBasis:`${isMedical?'Medical, dental, health-care and oral-health undergraduate':'Science and Engineering bachelor'} fee schedule: recurring tuition JPY ${annual.toLocaleString()} per year (JPY ${semester.toLocaleString()} per semester). The separately published one-time enrollment fee is JPY 282,000 and the general undergraduate entrance examination/application fee is JPY 17,000; neither is included in the recurring annual amount.`,rawStatement:isMedical?'2020年4月以降入学（予定）者 学部：授業料 年額642,960円／半期321,480円、入学料282,000円、検定料17,000円。':"Bachelor's degree, April 2019 or after: entrance examination fee JPY 17,000; enrollment fee JPY 282,000; tuition JPY 317,700 per semester / JPY 635,400 per year.",sourceUrl,sourceName:isMedical?'Institute of Science Tokyo valid former TMDU medical and dental undergraduate fee page':'Institute of Science Tokyo valid former Tokyo Tech science and engineering fee page',checkedAt,accessMethod:'direct-official-page',confidence:.995,nextReviewAt:'2027-04-01',note:`Science Tokyo's official central tuition page explicitly separates Science and Engineering from Medical and Dental Sciences. This exact identity is mapped to the ${isMedical?'medical/dental/health':'science/engineering'} schedule; merger-era fees are not averaged across the institution. The university warns that revised fees apply from the revision date.`}
  })
  await importCostReconciliation({schoolId,records,unresolved:[],catalogProgramCount:expectedCount,excludedCount:0,checkedAt,methodology:'Used Science Tokyo’s central tuition routing page and the two official affiliation-specific fee tables. Mapped 17 former Tokyo Tech science/engineering identities to JPY 635,400 and six medical/dental/health/oral-health identities to JPY 642,960. Enrollment and examination fees remain separately disclosed and are not included in recurring annual tuition.',note:'23/23 exact undergraduate identities have affiliation-specific official tuition evidence. No institution-wide average is used across the post-merger academic fields.'},resolve(root,'src/data/program-cost-evidence.verified.json'))
  process.stdout.write(`${schoolName}: ${records.length}/${identities.length} exact affiliation-specific annual fees complete; science/engineering=${science.length}, medical/dental/health=${medical.length}.\n`)
}
await main()
