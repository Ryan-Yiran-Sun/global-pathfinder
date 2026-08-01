import { canonicalCatalogUrl } from './catalog-reconciliation'

export type LiverpoolCourseRow={officialName:string;programUrl:string;degreeType:string;ucasCode?:string;duration?:string}

const decode=(value:string)=>value.replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#0*39;|&apos;/gi,"'").replace(/&rsquo;/gi,'’')
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

export const parseLiverpoolUndergraduateCards=(html:string,catalogUrl:string)=>{
  if(!/<title[^>]*>\s*Undergraduate\s*\|\s*Courses\s*\|\s*University of Liverpool\s*<\/title>/i.test(html))throw new Error('Liverpool: official Undergraduate Courses title was not found.')
  const cards=[...html.matchAll(/<section class=["']rb-card["'][^>]*>([\s\S]*?)<\/section>\s*<\/li>/gi)]
  const rows:LiverpoolCourseRow[]=[]
  for(const [index,card] of cards.entries()){
    const body=card[1]
    const degreeType=text(body.match(/<dl class=["']rb-tags[^>]*>[\s\S]*?<dd><span>([\s\S]*?)<\/span><\/dd>/i)?.[1]||'')
    const anchor=body.match(/<h3 class=["']rb-card__title["']>[\s\S]*?<a href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i)
    if(!degreeType||!anchor)throw new Error(`Liverpool: course card ${index+1} lacks its official award, name or URL.`)
    const officialName=text(anchor[2])
    const programUrl=canonicalCatalogUrl(new URL(decode(anchor[1]),catalogUrl).toString())
    rows.push({officialName,programUrl,degreeType,ucasCode:text(body.match(/<dt>UCAS code:<\/dt>\s*<dd>([\s\S]*?)<\/dd>/i)?.[1]||'')||undefined,duration:text(body.match(/<dt>Full-time:<\/dt>\s*<dd>([\s\S]*?)<\/dd>/i)?.[1]||'')||undefined})
  }
  if(rows.length!==252)throw new Error(`Liverpool: undergraduate card count changed (${rows.length}; expected 252).`)
  if(new Set(rows.map(row=>row.programUrl)).size!==252)throw new Error('Liverpool: duplicate official course URLs found inside the 252-card denominator.')
  return rows
}
