export type WaterlooDirectoryRow={officialName:string;programUrl:string;annotation:string}

const decodeHtml=(value:string)=>value
  .replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#0?39;|&apos;/gi,"'")
  .replace(/&ndash;|&#8211;/gi,'–').replace(/&mdash;|&#8212;/gi,'—')
  .replace(/&nbsp;/gi,' ').replace(/&#(\d+);/g,(_,code)=>String.fromCodePoint(Number(code)))
const text=(value:string)=>decodeHtml(value.replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim()

export const parseWaterlooDirectory=(html:string,catalogUrl:string):WaterlooDirectoryRow[]=>{
  const start=html.search(/<section\b[^>]*\bid=["']list["']/i)
  if(start<0)throw new Error('Waterloo: Programs A-Z section #list was not found.')
  const end=html.indexOf('</section>',start)
  if(end<0)throw new Error('Waterloo: Programs A-Z section is not closed.')
  const section=html.slice(start,end)
  const rows:WaterlooDirectoryRow[]=[]
  const anchor=/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>([^<]*(?=<br\b|<\/p>))/gi
  for(const match of section.matchAll(anchor))rows.push({officialName:text(match[2]),programUrl:new URL(match[1],catalogUrl).toString(),annotation:text(match[3])})
  if(rows.length!==113)throw new Error(`Waterloo: expected 113 published A-Z display rows, found ${rows.length}.`)
  return rows
}

const navigationNames=new Set([
  'Bachelor of Arts','Bachelor of Science','Business programs','Co-op programs','Education (teaching)',
  'Environmental programs at a glance','Minors and specializations','Optometry',
  'Pathways to medical school and other health professions','Pharmacy','Pre-law','Teaching',
])
export const classifyWaterlooDirectory=(rows:WaterlooDirectoryRow[])=>{
  const verified:WaterlooDirectoryRow[]=[]
  const excluded:Array<WaterlooDirectoryRow&{reason:string}>=[]
  const seenUrls=new Set<string>()
  for(const row of rows){
    if(navigationNames.has(row.officialName)){excluded.push({...row,reason:'Exact-page review confirms this is a degree explainer, cross-program collection, customization page, teaching/pre-law/professional-school pathway, or postsecondary-entry professional doctorate rather than a distinct bachelor applicant identity.'});continue}
    const key=new URL(row.programUrl).toString().replace(/\/$/,'')
    if(seenUrls.has(key)){excluded.push({...row,reason:'Duplicate display alias for an official program URL already reconciled in the same A-Z denominator.'});continue}
    seenUrls.add(key);verified.push(row)
  }
  return {verified,excluded}
}

export const parseWaterlooProgramPage=(html:string)=>{
  const title=text(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||'')
  const canonical=decodeHtml(html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)/i)?.[1]||'').trim()
  const degreeType=text(html.match(/<p>\s*Degree:\s*<br\s*\/?>\s*([\s\S]*?)<\/p>/i)?.[1]||'')
  return {title,canonical,degreeType}
}
