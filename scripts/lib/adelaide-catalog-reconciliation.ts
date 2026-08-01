import { canonicalCatalogUrl } from './catalog-reconciliation'

type FunnelbackMetadata=Record<string,string[]|undefined>
type FunnelbackResult={liveUrl:string;summary?:string;listMetadata?:FunnelbackMetadata}
type FunnelbackPacket={resultsSummary:{totalMatching:number;numRanks:number;currStart:number;currEnd:number;prevStart:number|null;nextStart:number|null};results:FunnelbackResult[]}
type FunnelbackResponse={response:{resultPacket:FunnelbackPacket}}

export type AdelaideDegreeRow={
  officialName:string
  degreeCode:string
  compositeId:string
  programUrl:string
  studentTypes:string[]
  courseModes:string[]
  locations:string[]
  studyAreas:string[]
  timeRequired:string
  summary:string
  cricosCodes:string[]
}

const first=(metadata:FunnelbackMetadata|undefined,key:string)=>metadata?.[key]?.[0]||''
const values=(metadata:FunnelbackMetadata|undefined,key:string)=>metadata?.[key]||[]

export const parseAdelaideSearchPage=(json:string)=>{
  let payload:FunnelbackResponse
  try{payload=JSON.parse(json) as FunnelbackResponse}catch{throw new Error('Adelaide University: official Funnelback response is not valid JSON.')}
  const packet=payload.response?.resultPacket
  if(!packet||!Array.isArray(packet.results)||!packet.resultsSummary)throw new Error('Adelaide University: official Funnelback response schema changed.')
  if(packet.results.length!==packet.resultsSummary.currEnd-packet.resultsSummary.currStart+1)throw new Error(`Adelaide University: page range ${packet.resultsSummary.currStart}-${packet.resultsSummary.currEnd} does not equal ${packet.results.length} results.`)
  return packet
}

export const reconcileAdelaideSearchPackets=(packets:FunnelbackPacket[])=>{
  const sorted=[...packets].sort((left,right)=>left.resultsSummary.currStart-right.resultsSummary.currStart)
  if(!sorted.length)throw new Error('Adelaide University: no official search packets were supplied.')
  const publishedTotal=sorted[0].resultsSummary.totalMatching
  let expectedStart=1
  for(const packet of sorted){
    if(packet.resultsSummary.totalMatching!==publishedTotal)throw new Error('Adelaide University: official search total changed between cached pages.')
    if(packet.resultsSummary.currStart!==expectedStart)throw new Error(`Adelaide University: search pagination gap before ${packet.resultsSummary.currStart}; expected ${expectedStart}.`)
    expectedStart=packet.resultsSummary.currEnd+1
  }
  if(expectedStart-1!==publishedTotal)throw new Error(`Adelaide University: ${expectedStart-1} cached search rows do not equal published total ${publishedTotal}.`)
  const all=sorted.flatMap(packet=>packet.results)
  if(new Set(all.map(result=>canonicalCatalogUrl(result.liveUrl))).size!==publishedTotal)throw new Error('Adelaide University: official search URLs are not unique across the complete result set.')

  const degreeRows=all.filter(result=>values(result.listMetadata,'resultType').includes('Degree'))
  if(degreeRows.length!==570)throw new Error(`Adelaide University: official Degree denominator changed (${degreeRows.length}; expected 570).`)
  const undergraduateRows=degreeRows.filter(result=>values(result.listMetadata,'studyLevel').includes('Undergraduate'))
  if(undergraduateRows.length!==315)throw new Error(`Adelaide University: official Undergraduate Degree denominator changed (${undergraduateRows.length}; expected 315).`)
  const records=undergraduateRows.map((result):AdelaideDegreeRow=>{
    const officialName=first(result.listMetadata,'shortTitle')
    const degreeCode=first(result.listMetadata,'degreeCode')
    const compositeId=first(result.listMetadata,'compositeID')
    if(!officialName||!degreeCode||!compositeId||!result.liveUrl)throw new Error('Adelaide University: undergraduate degree row is missing its official identity fields.')
    if(!/^Bachelor\b/i.test(officialName))throw new Error(`Adelaide University: undergraduate degree is not a bachelor identity: ${officialName}`)
    return {officialName,degreeCode,compositeId,programUrl:canonicalCatalogUrl(result.liveUrl),studentTypes:values(result.listMetadata,'studentType'),courseModes:values(result.listMetadata,'courseMode'),locations:values(result.listMetadata,'location'),studyAreas:values(result.listMetadata,'studyArea'),timeRequired:first(result.listMetadata,'timeRequired'),summary:result.summary||'',cricosCodes:values(result.listMetadata,'cricosCode')}
  })
  if(new Set(records.map(record=>record.compositeId)).size!==records.length||new Set(records.map(record=>record.degreeCode)).size!==records.length||new Set(records.map(record=>record.programUrl)).size!==records.length)throw new Error('Adelaide University: undergraduate degree identities are not unique by composite ID, degree code and exact URL.')
  return {publishedTotal,degreeRows,records}
}
