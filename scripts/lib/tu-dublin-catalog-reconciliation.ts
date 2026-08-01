import { canonicalCatalogUrl } from './catalog-reconciliation'

export type TuDublinDirectoryRow={officialName:string;programUrl:string}

const decode=(value:string)=>value.replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#0*39;|&apos;/gi,"'")
export const tuDublinText=(value:string)=>decode(value.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim()

export const parseTuDublinUndergraduateDirectory=(html:string,catalogUrl:string)=>{
  const start=html.search(/id=["']courseazundergrad["']/i)
  const end=html.search(/id=["']courseazpostgrad["']/i)
  const scope=html.slice(start,end>start?end:html.length)
  if(start<0||scope.length<10_000)throw new Error('TU Dublin: undergraduate A-Z section was not found.')
  const rows:TuDublinDirectoryRow[]=[]
  for(const match of scope.matchAll(/<li>\s*<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>\s*<\/li>/gi))rows.push({officialName:tuDublinText(match[2]),programUrl:canonicalCatalogUrl(new URL(decode(match[1]),catalogUrl).toString())})
  if(rows.length!==214)throw new Error(`TU Dublin: official undergraduate A-Z changed (${rows.length}; expected 214).`)
  if(new Set(rows.map(row=>row.programUrl.toLowerCase())).size!==214)throw new Error('TU Dublin: official undergraduate A-Z contains duplicate exact URLs.')
  if(rows.some(row=>new URL(row.programUrl).hostname!=='www.tudublin.ie'||!row.officialName))throw new Error('TU Dublin: an undergraduate A-Z row is invalid or outside the official domain.')
  return rows
}

export type TuDublinProgramPage={
  officialPageTitle:string
  canonicalUrl?:string
  qualification?:string
  nfqLevel?:number
  caoCode?:string
  duration?:string
  mode?:string
  location?:string
  visibleText:string
}

const labelledValue=(html:string,label:RegExp)=>{
  for(const match of html.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/gi))if(label.test(tuDublinText(match[1])))return tuDublinText(match[2])
  for(const row of html.matchAll(/<(?:tr|div|li)\b[^>]*>([\s\S]*?)<\/(?:tr|div|li)>/gi)){
    const text=tuDublinText(row[1]);if(!label.test(text))continue
    const cells=[...row[1].matchAll(/<(?:th|td|dt|dd|span|p|div)\b[^>]*>([\s\S]*?)<\/(?:th|td|dt|dd|span|p|div)>/gi)].map(cell=>tuDublinText(cell[1])).filter(Boolean)
    const labelIndex=cells.findIndex(value=>label.test(value));if(labelIndex>=0&&cells[labelIndex+1])return cells[labelIndex+1]
    const compact=text.replace(label,'').replace(/^\s*[:-]\s*/,'').trim();if(compact&&compact!==text)return compact
  }
  return undefined
}

export const parseTuDublinProgramPage=(html:string,baseUrl:string):TuDublinProgramPage=>{
  const visibleText=tuDublinText(html)
  const officialPageTitle=tuDublinText(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]||'')
  const canonicalMatch=html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)||html.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']canonical["']/i)
  const canonicalUrl=canonicalMatch?canonicalCatalogUrl(new URL(decode(canonicalMatch[1]),baseUrl).toString()):undefined
  const meta=(name:string)=>decode(html.match(new RegExp(`<meta\\b[^>]*name=["']${name}["'][^>]*content=["']([^"']*)["']`,'i'))?.[1]||'').trim()||undefined
  const qualification=labelledValue(html,/^(?:Qualification|Award)$/i)||meta('courseaward')||visibleText.match(/\b(?:Higher Certificate|Bachelor of (?:Arts|Business|Engineering|Science)|Bachelor Degree|Honours Bachelor Degree|Ordinary Bachelor Degree)\b[^|]{0,160}/i)?.[0]
  const nfqRaw=labelledValue(html,/^(?:NFQ Level|Award Level|Level)$/i)||visibleText.match(/\bNFQ\s*Level\s*[5-9]\b/i)?.[0]
  const nfqLevel=Number(nfqRaw?.match(/\b([5-9])\b/)?.[1])||undefined
  const caoCode=labelledValue(html,/^(?:CAO Code|Course Code)$/i)||visibleText.match(/\bTU\d{3}(?:\s*-\s*[A-Z]{3})?\b/)?.[0]
  const duration=labelledValue(html,/^Duration$/i)||meta('courseduration')
  const mode=labelledValue(html,/^(?:Mode of Study|Study Mode|Mode)$/i)||meta('courseMode')
  const location=labelledValue(html,/^(?:Campus|Location)$/i)||meta('courselocation')
  return {officialPageTitle,canonicalUrl,qualification,nfqLevel,caoCode,duration,mode,location,visibleText}
}
