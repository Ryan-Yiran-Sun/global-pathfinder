import { canonicalCatalogUrl } from './catalog-reconciliation'

export type SwinburneCourseType='bachelor degree'|'bachelor degree with honours'|'bachelor degree with work placement'|'double degree'|'honours degree'
export type SwinburneFunnelbackResult={title?:string;liveUrl?:string;indexUrl?:string;listMetadata?:Record<string,string[]>}

const metadata=(row:SwinburneFunnelbackResult,key:string)=>row.listMetadata?.[key]||[]
export const canonicalSwinburneProgramUrl=(value:string)=>{
  const url=new URL(value)
  url.hash=''
  url.searchParams.delete('student_type')
  return url.toString().replace(/\/$/,'')
}

export const reconcileSwinburneCourseQueries=(queryResults:Array<{courseType:SwinburneCourseType;total:number;rows:SwinburneFunnelbackResult[]}>)=>{
  const rowsByUrl=new Map<string,SwinburneFunnelbackResult>()
  const queryCounts:Record<string,number>=Object.fromEntries(queryResults.map(result=>[result.courseType,result.total]))
  for(const {courseType,total,rows} of queryResults){
    if(total!==rows.length)throw new Error(`Swinburne: ${courseType} query returned ${rows.length}/${total} rows; deterministic full retrieval did not close.`)
    for(const row of rows){
      const urlValue=row.liveUrl||row.indexUrl
      if(!urlValue||!row.title)throw new Error(`Swinburne: ${courseType} row is missing its exact title or URL.`)
      if(!metadata(row,'AccreditationStatus').some(value=>value.toLowerCase()==='current'))throw new Error(`Swinburne: ${courseType} query returned a non-current row.`)
      if(!metadata(row,'CourseTypes').some(value=>value.toLowerCase()===courseType))throw new Error(`Swinburne: ${courseType} query returned a mismatched course type.`)
      const programUrl=canonicalSwinburneProgramUrl(canonicalCatalogUrl(urlValue))
      if(!new URL(programUrl).pathname.startsWith('/course/'))throw new Error(`Swinburne: filtered result is outside the exact course namespace: ${programUrl}`)
      const existing=rowsByUrl.get(programUrl)
      if(existing&&existing.title!==row.title)throw new Error(`Swinburne: one exact URL has conflicting official titles: ${programUrl}`)
      if(existing){
        const listMetadata={...existing.listMetadata}
        for(const [key,values] of Object.entries(row.listMetadata||{}))listMetadata[key]=[...new Set([...(listMetadata[key]||[]),...values])]
        rowsByUrl.set(programUrl,{...existing,...row,listMetadata})
      }else rowsByUrl.set(programUrl,row)
    }
  }
  return {queryCounts,rows:[...rowsByUrl.entries()].sort(([left],[right])=>left.localeCompare(right))}
}
