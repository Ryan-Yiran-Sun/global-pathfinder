import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { InstitutionRankingCoverage, InstitutionRankingEvidence } from '../src/types'
import { writeJsonAtomic } from './lib/atomic-json'

type RankingSnapshot={generatedAt:string;checkedAt:string;methodology:string;records:InstitutionRankingEvidence[];coverage:InstitutionRankingCoverage[]}
type RankingManifest={publisher:string;rankingName:string;dimension:string;targetYears:number[];records:InstitutionRankingEvidence[]}
type TheAudit={generatedAt:string;checkedAt:string;sourceUrls:string[];methodology:string;audit:Array<{schoolId:string;name:string;years:unknown[]}>}

const root=process.cwd()
const schoolId='catalog-australia-23'
const checkedAt=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const paths={
  formal:resolve(root,'src/data/institution-rankings.verified.json'),
  the:resolve(root,'docs/the-world-rankings-2022-2026.verified.json'),
  usnews:resolve(root,'docs/usnews-best-global-universities-2021-2026.verified.json'),
  theEntities:resolve(root,'docs/ranking-entity-cache/the-university-entities.verified.json'),
}

const contaminated=(record:Pick<InstitutionRankingEvidence,'schoolId'|'sourceInstitutionName'>)=>record.schoolId===schoolId&&record.sourceInstitutionName==='Flinders University'
const targetYears:Record<string,number[]>={QS:[2027,2026,2025,2024,2023],THE:[2026,2025,2024,2023,2022],'US News Global':[2026,2024,2023,2022,2021]}

const main=async()=>{
  const before=JSON.parse(await readFile(paths.formal,'utf8')) as RankingSnapshot
  const removed=before.records.filter(contaminated)
  if(removed.length!==7)throw new Error(`Expected 7 contaminated UniSA/Flinders ranking rows, found ${removed.length}. Review the entity repair scope before continuing.`)
  const records=before.records.filter(record=>!contaminated(record))
  const unisa=records.filter(record=>record.schoolId===schoolId)
  if(!unisa.some(record=>record.publisher==='QS'&&record.sourceInstitutionName==='University of South Australia'))throw new Error('Repair would leave no verified historical UniSA publisher identity.')
  if(unisa.some(contaminated))throw new Error('Flinders publisher evidence still remains under the UniSA school identity.')
  const coverage=before.coverage.map(record=>{
    if(record.schoolId!==schoolId)return record
    const verifiedYears=[...new Set(unisa.filter(item=>item.publisher===record.publisher).map(item=>item.editionYear))].sort((a,b)=>b-a)
    const expected=targetYears[record.publisher]||record.targetYears
    return {...record,targetYears:expected,verifiedYears,status:(verifiedYears.length===expected.length?'complete':'partial') as InstitutionRankingCoverage['status'],checkedAt,note:verifiedYears.length===expected.length?'All five target editions have explicit publisher-specific evidence.':`${verifiedYears.length}/${expected.length} target editions have exact-entity publisher evidence; missing years receive no inferred rank. Entity-contaminated Flinders rows were removed from the historical UniSA identity.`}
  })
  await writeJsonAtomic(paths.formal,{...before,generatedAt:new Date().toISOString(),checkedAt,methodology:`${before.methodology} Entity integrity repair: publisher rows must remain attached to the exact institution identity; Flinders evidence is never assigned to historical UniSA or Adelaide University.`,records,coverage})

  for(const path of [paths.the,paths.usnews]){
    const manifest=JSON.parse(await readFile(path,'utf8')) as RankingManifest
    await writeJsonAtomic(path,{...manifest,records:manifest.records.filter(record=>!contaminated(record))})
  }
  const theAudit=JSON.parse(await readFile(paths.theEntities,'utf8')) as TheAudit
  await writeJsonAtomic(paths.theEntities,{...theAudit,generatedAt:new Date().toISOString(),checkedAt,methodology:`${theAudit.methodology} Historical UniSA is a retired identity after the 2026 Adelaide University merger; a similar Flinders entity is not a valid match and remains unresolved rather than copied.`,audit:theAudit.audit.map(record=>record.schoolId===schoolId?{...record,years:targetYears.THE.map(year=>({year,status:'unresolved-entity'}))}:record)})
  process.stdout.write(`Ranking entity repair: removed ${removed.length} Flinders rows from historical UniSA; retained ${unisa.length} exact-entity UniSA rows; missing THE/U.S. News years remain gaps.\n`)
}

await main()
