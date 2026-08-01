import { canonicalCatalogUrl } from './catalog-reconciliation'

export type ExeterUndergraduateCourseRow={officialName:string;programUrl:string;subjectGroups:string[]}

const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&nbsp;|&#160;/gi,' ').replace(/&quot;/gi,'"').replace(/&#0*39;|&apos;/gi,"'").replace(/&rsquo;/gi,'’')
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

export const parseExeterUndergraduateCourses=(html:string,catalogUrl:string)=>{
  if(!/<title[^>]*>[\s\S]*?Undergraduate Degrees and Courses[\s\S]*?University of Exeter[\s\S]*?<\/title>/i.test(html))throw new Error('University of Exeter: official undergraduate degrees title was not found.')
  if(!/Search for a course\s*\(2027 entry\)/i.test(html))throw new Error('University of Exeter: official 2027-entry course heading was not found.')
  const start=html.search(/<div id=["']all-courses-A-Z["']/i)
  const end=html.indexOf('<footer',start)
  if(start<0||end<=start)throw new Error('University of Exeter: official A-Z course boundaries were not found.')
  const scope=html.slice(start,end)
  const occurrences:Array<{officialName:string;programUrl:string;subjectGroup:string}>=[]
  for(const subjectMatch of scope.matchAll(/<li class=["']subject["']>([\s\S]*?)(?=<li class=["']subject["']>|<\/ul>\s*<\/div>|$)/gi)){
    const block=subjectMatch[1]
    const subjectGroup=text(block.match(/<button[^>]*class=["']accordion-toggle["'][^>]*>([\s\S]*?)<\/button>/i)?.[1]||'')
    if(!subjectGroup)throw new Error('University of Exeter: a subject accordion is missing its official heading.')
    for(const course of block.matchAll(/<li class=["']course["']><a href=["']([^"']+)["']>([\s\S]*?)<\/a><\/li>/gi))occurrences.push({programUrl:canonicalCatalogUrl(new URL(decode(course[1]),catalogUrl).toString()),officialName:text(course[2]),subjectGroup})
  }
  if(occurrences.length!==279)throw new Error(`University of Exeter: official subject-row count changed (${occurrences.length}; expected 279).`)
  const grouped=new Map<string,typeof occurrences>()
  for(const occurrence of occurrences){const group=grouped.get(occurrence.programUrl)||[];group.push(occurrence);grouped.set(occurrence.programUrl,group)}
  if(grouped.size!==225)throw new Error(`University of Exeter: unique exact course count changed (${grouped.size}; expected 225).`)
  const rows:ExeterUndergraduateCourseRow[]=[]
  for(const [programUrl,group] of grouped){
    const names=[...new Set(group.map(item=>item.officialName))]
    const canonicalName=[...names].sort((left,right)=>right.length-left.length||left.localeCompare(right))[0]
    if(names.length>2||names.some(name=>text(name.replace(/\s*\(Cornwall\)$/i,''))!==text(canonicalName.replace(/\s*\(Cornwall\)$/i,''))))throw new Error(`University of Exeter: one exact URL has conflicting official names: ${names.join(' / ')}`)
    rows.push({officialName:canonicalName,programUrl,subjectGroups:[...new Set(group.map(item=>item.subjectGroup))]})
  }
  if(rows.some(row=>!row.officialName||new URL(row.programUrl).hostname!=='www.exeter.ac.uk'))throw new Error('University of Exeter: a reconciled row is outside the official Exeter domain.')
  return {occurrences,rows}
}
