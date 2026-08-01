import { canonicalCatalogUrl } from './catalog-reconciliation'

export type StrathclydeCourseRow={officialName:string;programUrl:string;ucasCode?:string;isUndergraduate:boolean}

const decode=(value:string)=>value.replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#0*39;|&apos;/gi,"'").replace(/&rsquo;/gi,'’')
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

export const parseStrathclydeUndergraduateCards=(html:string,catalogUrl:string)=>{
  if(!/<title[^>]*>[\s\S]*?Undergraduate Courses in Scotland, UK[\s\S]*?<\/title>/i.test(html))throw new Error('Strathclyde: official Undergraduate Courses title was not found.')
  const rows:StrathclydeCourseRow[]=[]
  for(const card of html.matchAll(/<article class=["']searchitem[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi)){
    const body=card[1]
    const anchor=body.match(/<a href=["']([^"']*\/courses\/undergraduate\/[^"']+)["'][^>]+class=["']course-search-result__link["']/i)
    if(!anchor)continue
    const officialName=text(body.match(/<h2>([\s\S]*?)<\/h2>/i)?.[1]||'')
    if(!officialName)throw new Error('Strathclyde: one undergraduate-path course card lacks its official H2 title.')
    rows.push({officialName,programUrl:canonicalCatalogUrl(new URL(decode(anchor[1]),catalogUrl).toString()),ucasCode:text(body.match(/UCAS code:\s*([^<]+)/i)?.[1]||'')||undefined,isUndergraduate:/fa-graduation-cap[\s\S]*?Undergraduate/i.test(body)})
  }
  if(rows.length!==260)throw new Error(`Strathclyde: undergraduate-path card count changed (${rows.length}; expected 260).`)
  if(new Set(rows.map(row=>row.programUrl)).size!==260)throw new Error('Strathclyde: duplicate exact URLs found inside the 260-card undergraduate-path denominator.')
  return rows
}
