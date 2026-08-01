import type { InstitutionRankingEvidence } from '../../types'

export interface RankingPublisherChoice { schoolId:string;publisher:InstitutionRankingEvidence['publisher'] }

export const resolveRankingPublisher=(choice:RankingPublisherChoice,schoolId:string,fallback:InstitutionRankingEvidence['publisher'])=>
  choice.schoolId===schoolId?choice.publisher:fallback

export const isNumericRanking=(record:InstitutionRankingEvidence)=>Boolean(record.rank)&&(record.rankType==='exact'||record.rankType==='tied')

export const rankingTimeline=(series:InstitutionRankingEvidence[],targetYears:number[]=[])=>
  [...new Set((targetYears.length?targetYears:series.map(record=>record.editionYear)))].sort((a,b)=>a-b)

export const rankingLineSegments=(series:InstitutionRankingEvidence[],timeline:number[])=>{
  const byYear=new Map(series.map(record=>[record.editionYear,record]))
  const segments:InstitutionRankingEvidence[][]=[]
  let current:InstitutionRankingEvidence[]=[]
  for(const year of timeline){
    const record=byYear.get(year)
    if(record&&isNumericRanking(record)) current.push(record)
    else if(current.length){segments.push(current);current=[]}
  }
  if(current.length)segments.push(current)
  return segments
}

export const rankingYearProgress=(editionYear:number,timeline:number[])=>{
  if(timeline.length<=1)return .5
  const minimum=Math.min(...timeline),maximum=Math.max(...timeline)
  return (editionYear-minimum)/Math.max(maximum-minimum,1)
}
