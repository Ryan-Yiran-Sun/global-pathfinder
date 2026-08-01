import { canonicalCatalogUrl } from './catalog-reconciliation'

export type TrinityUndergraduateCourseRow={
  officialName:string
  programUrl:string
  duration:string
  publishedPlaces:number|null
  details:string[]
}

const decodeHtml=(value:string)=>value
  .replace(/&nbsp;|&#160;/gi,' ')
  .replace(/&amp;/gi,'&')
  .replace(/&quot;/gi,'"')
  .replace(/&#0*39;|&apos;/gi,"'")
  .replace(/&rsquo;/gi,'’')

const plainText=(value:string)=>decodeHtml(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

export const parseTrinityUndergraduateCatalog=(html:string,catalogUrl:string)=>{
  if(!/<title[^>]*>[\s\S]*?A-Z of UG courses[\s\S]*?Trinity College Dublin[\s\S]*?<\/title>/i.test(html))throw new Error('Trinity College Dublin: official A-Z of UG courses title was not found.')
  const publishedMatch=html.match(/<span class=["']results["']>\s*Results\s+(\d+)\s*-\s*(\d+)\s+of\s+(\d+)\s*<\/span>/i)
  if(!publishedMatch)throw new Error('Trinity College Dublin: official published result denominator was not found.')
  const publishedStart=Number(publishedMatch[1])
  const publishedEnd=Number(publishedMatch[2])
  const publishedTotal=Number(publishedMatch[3])
  if(publishedStart!==1||publishedEnd!==publishedTotal)throw new Error(`Trinity College Dublin: cached A-Z page is not the complete result set (${publishedStart}-${publishedEnd} of ${publishedTotal}).`)

  const scopeStart=html.search(/<div id=["']search-results["']/i)
  const scopeEnd=html.indexOf('<!-- / Pagination-->',scopeStart)
  if(scopeStart<0||scopeEnd<=scopeStart)throw new Error('Trinity College Dublin: official course result boundaries were not found.')
  const scope=html.slice(scopeStart,scopeEnd)
  const rows:TrinityUndergraduateCourseRow[]=[]
  for(const match of scope.matchAll(/<div class=["']course-listing-result["']>([\s\S]*?)(?=<div class=["']course-listing-result["']>|<!-- Pagination-->|$)/gi)){
    const block=match[1]
    const identity=block.match(/<div class=["']course-title["']>\s*<a href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>\s*<\/div>/i)
    if(!identity)throw new Error('Trinity College Dublin: a published course row is missing its exact title or URL.')
    const details=[...block.matchAll(/<span[^>]*>([\s\S]*?)<\/span>/gi)].map(detail=>plainText(detail[1])).filter(Boolean)
    const duration=details.find(detail=>/\b(?:year|years)\b/i.test(detail))||''
    const placesText=details.find(detail=>/^\d+\s+Places$/i.test(detail))
    rows.push({officialName:plainText(identity[2]),programUrl:canonicalCatalogUrl(new URL(decodeHtml(identity[1]),catalogUrl).toString()),duration,publishedPlaces:placesText?Number.parseInt(placesText,10):null,details})
  }
  if(rows.length!==publishedTotal)throw new Error(`Trinity College Dublin: parsed ${rows.length} course rows but the official page publishes ${publishedTotal}.`)
  if(new Set(rows.map(row=>row.programUrl)).size!==rows.length)throw new Error('Trinity College Dublin: exact course URLs are not unique across the official A-Z directory.')
  if(new Set(rows.map(row=>row.officialName)).size!==rows.length)throw new Error('Trinity College Dublin: official course names are not unique across the A-Z directory.')
  if(rows.some(row=>!row.officialName||!row.programUrl.includes('/courses/undergraduate/courses/')))throw new Error('Trinity College Dublin: a row is outside the exact undergraduate course route.')
  return {publishedTotal,rows}
}
