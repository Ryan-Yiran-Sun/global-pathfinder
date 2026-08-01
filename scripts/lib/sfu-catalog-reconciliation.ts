import { canonicalCatalogUrl } from './catalog-reconciliation'

export type SfuUndergraduateProgramRow={officialName:string;programUrl:string}

const decodeHtml=(value:string)=>value
  .replace(/&amp;/gi,'&')
  .replace(/&quot;/gi,'"')
  .replace(/&nbsp;|&#160;/gi,' ')
  .replace(/&#0*39;|&apos;/gi,"'")
  .replace(/&rsquo;/gi,'’')

const text=(value:string)=>decodeHtml(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

export const parseSfuUndergraduatePrograms=(html:string,catalogUrl:string)=>{
  if(!/<title[^>]*>[\s\S]*?A-Z Programs[\s\S]*?Undergraduate Admission[\s\S]*?Simon Fraser University[\s\S]*?<\/title>/i.test(html))throw new Error('Simon Fraser University: official undergraduate A-Z title was not found.')
  const start=html.search(/<main\b/i)
  const end=html.indexOf('</main>',start)
  if(start<0||end<=start)throw new Error('Simon Fraser University: official main-content boundaries were not found.')
  const scope=html.slice(start,end)
  const rows:SfuUndergraduateProgramRow[]=[]
  for(const match of scope.matchAll(/<a\b[^>]*href=["']([^"']*\/students\/admission\/programs\/a-z\/[a-z0-9-]+\/[^"'#?]+\.html)["'][^>]*title=["']([^"']+)["'][^>]*>[\s\S]*?<\/a>/gi))rows.push({programUrl:canonicalCatalogUrl(new URL(decodeHtml(match[1]),catalogUrl).toString()),officialName:text(match[2])})
  if(rows.length!==207)throw new Error(`Simon Fraser University: official A-Z program row count changed (${rows.length}; expected 207).`)
  if(new Set(rows.map(row=>row.programUrl)).size!==rows.length)throw new Error('Simon Fraser University: exact program URLs are not unique across the official A-Z page.')
  if(rows.some(row=>!row.officialName||!new URL(row.programUrl).pathname.startsWith('/students/admission/programs/a-z/')))throw new Error('Simon Fraser University: a parsed row is outside the exact undergraduate A-Z route.')
  return rows
}
