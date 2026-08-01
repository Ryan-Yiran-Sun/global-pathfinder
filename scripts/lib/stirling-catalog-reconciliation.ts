import { canonicalCatalogUrl } from './catalog-reconciliation'

export type StirlingUndergraduateCourseRow={officialName:string;programUrl:string;startDates:string[];studyModes:string[];deliveryModes:string[]}

const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&nbsp;|&#160;/gi,' ').replace(/&quot;/gi,'"').replace(/&#0*39;|&apos;/gi,"'").replace(/&rsquo;/gi,'’').replace(/&#8239;/gi,' ')
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())
const splitValues=(value:string)=>text(value).split(',').map(item=>item.trim()).filter(Boolean)

export const parseStirlingUndergraduateListing=(html:string,catalogUrl:string)=>{
  if(!/<title[^>]*>[\s\S]*?Undergraduate course listing[\s\S]*?University of Stirling[\s\S]*?<\/title>/i.test(html))throw new Error('University of Stirling: official undergraduate course listing title was not found.')
  const start=html.search(/<h1[^>]*>\s*Undergraduate courses\s*<\/h1>/i)
  const end=html.indexOf('</main>',start)
  if(start<0||end<=start)throw new Error('University of Stirling: official undergraduate listing boundaries were not found.')
  const scope=html.slice(start,end)
  const rows:StirlingUndergraduateCourseRow[]=[]
  for(const match of scope.matchAll(/<div class=["']cell small-12[^"']*["'][^>]*>\s*<h2[^>]*><a href=["']([^"']+)["']>([\s\S]*?)<\/a><\/h2>[\s\S]*?<strong[^>]*>Start dates<\/strong><p[^>]*>([\s\S]*?)<\/p>[\s\S]*?<strong[^>]*>Study modes<\/strong><p[^>]*>([\s\S]*?)<\/p>[\s\S]*?<strong[^>]*>Delivery<\/strong><p[^>]*>([\s\S]*?)<\/p>[\s\S]*?<\/div><\/div><\/div>/gi))rows.push({programUrl:canonicalCatalogUrl(new URL(decode(match[1]),catalogUrl).toString()),officialName:text(match[2]),startDates:splitValues(match[3]),studyModes:splitValues(match[4]),deliveryModes:splitValues(match[5])})
  if(rows.length!==63)throw new Error(`University of Stirling: official active course-card count changed (${rows.length}; expected 63).`)
  if(new Set(rows.map(row=>row.programUrl)).size!==rows.length||new Set(rows.map(row=>row.officialName)).size!==rows.length)throw new Error('University of Stirling: active exact course identities are not unique.')
  if(rows.some(row=>!row.officialName||!new URL(row.programUrl).pathname.startsWith('/courses/ug/')))throw new Error('University of Stirling: an active course card is missing its exact undergraduate route.')
  return rows
}
