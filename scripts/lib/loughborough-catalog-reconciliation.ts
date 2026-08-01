import { canonicalCatalogUrl } from './catalog-reconciliation'

export type LoughboroughUndergraduateCourseRow={officialName:string;degreeType:string;programUrl:string}

const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&nbsp;|&#160;/gi,' ').replace(/&quot;/gi,'"').replace(/&#0*39;|&apos;/gi,"'").replace(/&rsquo;/gi,'’')
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

export const parseLoughboroughUndergraduateCourses=(html:string,catalogUrl:string)=>{
  if(!/<title[^>]*>[\s\S]*?A-Z of undergraduate courses[\s\S]*?Loughborough University[\s\S]*?<\/title>/i.test(html))throw new Error('Loughborough University: official undergraduate A-Z title was not found.')
  const start=html.search(/<ul class=["']list list--courses js-courses-list["']/i)
  const end=html.indexOf('</ul>',start)
  if(start<0||end<=start)throw new Error('Loughborough University: official course-list boundaries were not found.')
  const scope=html.slice(start,end)
  const rows:LoughboroughUndergraduateCourseRow[]=[]
  for(const match of scope.matchAll(/<li class=["']list__item js-course[^"']*["'][^>]*>[\s\S]*?<a class=["']list__link["'] href=["']([^"']+)["']>[\s\S]*?<span class=["']list__heading-title["']>([\s\S]*?)<\/span>[\s\S]*?<span class=["']list__heading-qualification["']>([\s\S]*?)<\/span>[\s\S]*?<\/li>/gi))rows.push({programUrl:canonicalCatalogUrl(new URL(decode(match[1]),catalogUrl).toString()),officialName:text(match[2]),degreeType:text(match[3])})
  if(rows.length!==124)throw new Error(`Loughborough University: official course-card count changed (${rows.length}; expected 124).`)
  if(new Set(rows.map(row=>row.programUrl)).size!==rows.length)throw new Error('Loughborough University: exact course URLs are not unique across the official A-Z list.')
  if(rows.some(row=>!row.officialName||!row.degreeType||!new URL(row.programUrl).pathname.startsWith('/study/undergraduate/courses/')))throw new Error('Loughborough University: a course card is missing its official identity fields or exact route.')
  return rows
}
