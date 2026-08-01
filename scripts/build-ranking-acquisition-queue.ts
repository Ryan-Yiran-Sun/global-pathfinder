import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../src/data/schools'
import type { InstitutionRankingCoverage, InstitutionRankingEvidence } from '../src/types'

type Snapshot={records:InstitutionRankingEvidence[];coverage:InstitutionRankingCoverage[]}
type EditionState='ranked'|'verified-not-ranked'|'publisher-did-not-publish'|'evidence-not-acquired'

export type RankingEditionAudit={
  editionYear:number
  state:EditionState
  recordId?:string
  sourceUrl?:string
}

const publishers=[
  {publisher:'QS' as const,rankingName:'QS World University Rankings',targetYears:[2027,2026,2025,2024,2023]},
  {publisher:'THE' as const,rankingName:'Times Higher Education World University Rankings',targetYears:[2026,2025,2024,2023,2022]},
  {publisher:'US News Global' as const,rankingName:'U.S. News Best Global Universities',targetYears:[2026,2024,2023,2022,2021]},
]

export const auditRankingEditions=(records:InstitutionRankingEvidence[],targetYears:number[]):RankingEditionAudit[]=>{
  const byYear=new Map(records.map(record=>[record.editionYear,record]))
  return targetYears.map(editionYear=>{
    const record=byYear.get(editionYear)
    if(!record)return {editionYear,state:'evidence-not-acquired'}
    const state:EditionState=record.rankType==='not-ranked'?'verified-not-ranked':record.rankType==='not-published'?'publisher-did-not-publish':'ranked'
    return {editionYear,state,recordId:record.id,sourceUrl:record.sourceUrl}
  })
}

const main=async()=>{
  const root=process.cwd()
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/institution-rankings.verified.json'),'utf8')) as Snapshot
  const institutions=allSchools.map(school=>{
    const series=publishers.map(config=>{
      const records=snapshot.records.filter(record=>record.schoolId===school.id&&record.publisher===config.publisher&&record.rankingName===config.rankingName&&record.dimension==='overall')
      const editions=auditRankingEditions(records,config.targetYears)
      const acquired=editions.filter(item=>item.state!=='evidence-not-acquired').length
      return {publisher:config.publisher,rankingName:config.rankingName,targetYears:config.targetYears,acquiredEditions:acquired,status:acquired===config.targetYears.length?'complete':'acquisition-required',editions,missingYears:editions.filter(item=>item.state==='evidence-not-acquired').map(item=>item.editionYear)}
    })
    return {schoolId:school.id,name:school.name,country:school.country,series,missingEditionCount:series.reduce((sum,item)=>sum+item.missingYears.length,0)}
  }).sort((left,right)=>right.missingEditionCount-left.missingEditionCount||left.name.localeCompare(right.name))
  const output={
    generatedAt:new Date().toISOString(),
    methodology:'A missing record is classified only as evidence-not-acquired. An institution is classified as verified-not-ranked or an edition as publisher-did-not-publish only when an explicit publisher-edition evidence record exists; ranks are never copied or inferred across editions.',
    summary:Object.fromEntries(publishers.map(config=>{const series=institutions.map(item=>item.series.find(row=>row.publisher===config.publisher)!);return [config.publisher,{institutions:series.length,completeInstitutions:series.filter(item=>item.status==='complete').length,missingInstitutions:series.filter(item=>item.status!=='complete').length,missingEditions:series.reduce((sum,item)=>sum+item.missingYears.length,0),verifiedNotRanked:series.flatMap(item=>item.editions).filter(item=>item.state==='verified-not-ranked').length,publisherDidNotPublish:series.flatMap(item=>item.editions).filter(item=>item.state==='publisher-did-not-publish').length}]})),
    institutions,
  }
  const outputPath=resolve(root,'docs/ranking-edition-acquisition-queue.json')
  await writeFile(outputPath,`${JSON.stringify(output,null,2)}\n`,'utf8')
  process.stdout.write(`${JSON.stringify(output.summary,null,2)}\n`)
}

if(process.argv[1]?.endsWith('build-ranking-acquisition-queue.ts'))await main()
