import { canonicalCatalogUrl } from './catalog-reconciliation'

export type SaintMarysDirectoryRow={officialName:string;programUrl:string}
export type SaintMarysProgramPage={title:string;headings:string[];degreeTypes:string[];qualifiesAsBachelorIdentity:boolean;exclusionReason?:string}

const decode=(value:string)=>value
  .replace(/&#8203;|&ZeroWidthSpace;/gi,'')
  .replace(/&nbsp;|&#160;/gi,' ')
  .replace(/&amp;/gi,'&')
  .replace(/&quot;/gi,'"')
  .replace(/&#0*39;|&apos;/gi,"'")
  .replace(/&rsquo;|&#8217;/gi,'’')
  .replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
const text=(value:string)=>decode(value.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim()

export const parseSaintMarysProgramsDirectory=(html:string,catalogUrl:string)=>{
  if(!/<h1\b[^>]*>\s*Programs A-(?:&#8203;)?Z\s*<\/h1>/i.test(html))throw new Error("Saint Mary's: official Programs A-Z heading was not found.")
  const start=html.indexOf('<ul class="nav leveltwo" id="/undergraduate/programs/">')
  const end=start<0?-1:html.indexOf('</ul>',start)
  if(start<0||end<0)throw new Error("Saint Mary's: complete Programs A-Z navigation boundary was not found.")
  const rows=[...html.slice(start,end).matchAll(/<li>\s*<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>\s*<\/li>/gi)].map(match=>({officialName:text(match[2]),programUrl:canonicalCatalogUrl(new URL(decode(match[1]),catalogUrl).toString())}))
  if(rows.length!==59)throw new Error(`Saint Mary's: official 2026-2027 Programs A-Z changed (${rows.length}; expected 59 entries).`)
  if(new Set(rows.map(row=>row.programUrl.toLowerCase())).size!==59)throw new Error("Saint Mary's: Programs A-Z contains duplicate exact URLs.")
  return rows
}

const normalizedTitle=(value:string)=>value.replace(/\s*\(formerly[^)]*\)\s*/i,' ').replace(/&/g,'and').replace(/\s+/g,' ').trim().toLowerCase()
export const saintMarysTitleMatches=(directoryName:string,pageTitle:string)=>{
  const left=normalizedTitle(directoryName)
  const right=normalizedTitle(pageTitle)
  return left===right||(left==='religion'&&right==='religious studies')||(left==='religious studies'&&right==='religion')||(left==='earth science'&&right==='geology')||(left==='geology'&&right==='earth science')
}

export const parseSaintMarysProgramPage=(html:string):SaintMarysProgramPage=>{
  const title=text(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||'')
  if(!title)throw new Error("Saint Mary's: exact program page has no H1.")
  const headings=[...html.matchAll(/<h[2-4]\b[^>]*>([\s\S]*?)<\/h[2-4]>/gi)].map(match=>text(match[1])).filter(value=>value&&!/^arrow_downward|^Print Options$/i.test(value))
  const body=text(html)
  const hasMajor=headings.some(value=>/\bMajor\b/i.test(value)&&!/\bMinor\b/i.test(value))
  const hasHonours=headings.some(value=>/\bHonours\b/i.test(value)&&!/\bMinor\b/i.test(value))
  const hasStandaloneBachelor=headings.some(value=>/^Bachelor of /i.test(value))
  const qualifiesAsBachelorIdentity=hasMajor||hasHonours||hasStandaloneBachelor
  const degreeTypes=[...new Set([
    ...[...body.matchAll(/\bBachelor of (Arts|Commerce|Science|Environmental Studies)\b/gi)].map(match=>`Bachelor of ${match[1][0].toUpperCase()}${match[1].slice(1).toLowerCase()}`),
    ...(/\bBachelor of Engineering in Resource Engineering\b/i.test(body)?['Bachelor of Engineering in Resource Engineering']:[]),
    ...(/\bBachelor of Science \(General\) with Diploma in Engineering\b/i.test(body)?['Bachelor of Science (General) with Diploma in Engineering']:[]),
    ...(/\bBachelor of Science with Major and Diploma in Engineering\b/i.test(body)?['Bachelor of Science with Major and Diploma in Engineering']:[]),
  ])]
  if(qualifiesAsBachelorIdentity&&!degreeTypes.length)throw new Error(`Saint Mary's ${title}: formal major/honours/degree heading has no identifiable bachelor degree context.`)
  let exclusionReason:string|undefined
  if(!qualifiesAsBachelorIdentity){
    if(!headings.length)exclusionReason='Official current Calendar page is a legacy or navigation-only entry and publishes no formal current program requirement heading.'
    else if(headings.every(value=>/\bMinor\b/i.test(value)||!/(?:Major|Honours|Bachelor|Certificate|Concentration)/i.test(value)))exclusionReason='Official current Calendar page publishes only a minor, not a bachelor major or standalone bachelor degree.'
    else if(headings.some(value=>/\bCertificate\b/i.test(value))&&!headings.some(value=>/(?:Major|Honours|Bachelor)/i.test(value)))exclusionReason='Official current Calendar page publishes certificate/concentration options but no bachelor major or standalone bachelor degree.'
    else exclusionReason='Official current Calendar page publishes no bachelor major, honours route or standalone bachelor degree.'
  }
  return {title,headings,degreeTypes,qualifiesAsBachelorIdentity,exclusionReason}
}
