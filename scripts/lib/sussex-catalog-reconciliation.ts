import { canonicalCatalogUrl } from './catalog-reconciliation'

export type SussexCourseRow={officialName:string;programUrl:string;degreeType:string}

const decode=(value:string)=>value.replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#0*39;|&apos;/gi,"'").replace(/&rsquo;/gi,'’')
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

export const parseSussexUndergraduateRows=(html:string,catalogUrl:string)=>{
  if(!/<title[^>]*>[\s\S]*?Undergraduate Courses, Degrees[\s\S]*?University of Sussex[\s\S]*?<\/title>/i.test(html))throw new Error('Sussex: official Undergraduate Courses title was not found.')
  const start=html.search(/<ul class=["']accordion course-list[^"']*["']/i)
  const end=html.indexOf('</main>',start)
  if(start<0||end<=start)throw new Error('Sussex: official accordion course-list boundaries were not found.')
  const scope=html.slice(start,end)
  const rows:SussexCourseRow[]=[]
  for(const match of scope.matchAll(/<li><a href=["']([^"']*\/study\/undergraduate\/courses\/[^"'#?]+)["'][^>]*>\s*<span class=["']title["']>([\s\S]*?)<\/span>\s*<br\s*\/?>\s*<span class=["']variants["']>([\s\S]*?)<\/span>\s*<\/a><\/li>/gi))rows.push({programUrl:canonicalCatalogUrl(new URL(decode(match[1]),catalogUrl).toString()),officialName:text(match[2]),degreeType:text(match[3])})
  if(rows.length!==375)throw new Error(`Sussex: official accordion row count changed (${rows.length}; expected 375).`)
  if(new Set(rows.map(row=>row.programUrl)).size!==176)throw new Error(`Sussex: unique exact course count changed (${new Set(rows.map(row=>row.programUrl)).size}; expected 176).`)
  return rows
}
