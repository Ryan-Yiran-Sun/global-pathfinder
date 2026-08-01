import { canonicalCatalogUrl } from './catalog-reconciliation'

export type DrupalStudyFinderRow={
  officialName:string
  programUrl:string
  degreeType:string
  teachingLanguage:string[]
  duration?:string
}

export type DrupalStudyFinderPage={
  displayedStart:number
  displayedEnd:number
  publishedTotal:number
  rows:DrupalStudyFinderRow[]
}

const decode=(value:string)=>value
  .replace(/&nbsp;|&#160;/gi,' ')
  .replace(/&amp;/gi,'&')
  .replace(/&quot;/gi,'"')
  .replace(/&#0*39;|&apos;/gi,"'")
  .replace(/&gt;/gi,'>')
  .replace(/&lt;/gi,'<')
  .replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))

const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

const metadataAfterLabel=(body:string,label:string)=>{
  const escaped=label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
  const match=body.match(new RegExp(`aria-label=["']${escaped}["'][\\s\\S]*?<\\/svg>\\s*([^<]+)<\\/li>`,'i'))
  return match?text(match[1]):''
}

export const parseErasmusBachelorPage=(html:string,catalogUrl:string,pageIndex:number):DrupalStudyFinderPage=>{
  const totalMatch=html.match(/<h2[^>]*>\s*(\d+)\s+results\s*<\/h2>/i)
  if(!totalMatch)throw new Error(`Erasmus: page ${pageIndex+1} lacks the published result total.`)
  const markers=[...html.matchAll(/<h3[^>]+class=["'][^"']*\bteaser__title\b[^"']*["'][^>]*>/gi)]
  const rows:DrupalStudyFinderRow[]=[]
  for(const [index,marker] of markers.entries()){
    const body=html.slice(marker.index!,markers[index+1]?.index??html.length)
    const anchor=body.match(/<a[^>]+href=["']([^"']*\/en\/bachelor\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/i)
    if(!anchor)continue
    const degreeType=metadataAfterLabel(body,'Programme level')
    if(!/^Bachelor$/i.test(degreeType))continue
    const language=metadataAfterLabel(body,'Instruction language')
    rows.push({
      officialName:text(anchor[2]),
      programUrl:canonicalCatalogUrl(new URL(decode(anchor[1]),catalogUrl).toString()),
      degreeType,
      teachingLanguage:language?[language]:[],
      duration:metadataAfterLabel(body,'Duration')||undefined,
    })
  }
  const publishedTotal=Number(totalMatch[1])
  const displayedStart=pageIndex*10+1
  return {displayedStart,displayedEnd:displayedStart+rows.length-1,publishedTotal,rows}
}

export const parseRadboudBachelorPage=(html:string,catalogUrl:string,pageIndex:number):DrupalStudyFinderPage=>{
  const rangeMatch=text(html).match(/Result\s+(\d+)\s*-\s*(\d+)\s+of\s+(\d+)\s+results/i)
  if(!rangeMatch)throw new Error(`Radboud: page ${pageIndex+1} lacks the published result range.`)
  const markers=[...html.matchAll(/<h2[^>]+class=["'][^"']*\bcard__title\b[^"']*["'][^>]*>/gi)]
  const rows:DrupalStudyFinderRow[]=[]
  for(const [index,marker] of markers.entries()){
    const body=html.slice(marker.index!,markers[index+1]?.index??html.length)
    const anchor=body.match(/<a[^>]+href=["']([^"']*\/en\/education\/bachelors\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/i)
    if(!anchor)continue
    const degreeBlock=body.match(/meta-data__item--extra-field-type-of-programme[^>]*>([\s\S]*?)<\/span>/i)?.[1]||''
    const degreeType=text(degreeBlock)
    if(!/^Bachelor'?s?$/i.test(degreeType))continue
    const languageBlock=body.match(/meta-data__item--extra-field-language-percentage[^>]*>([\s\S]*?)<\/span>\s*<\/span>/i)?.[1]||''
    const code=text(languageBlock).match(/\b(EN|NL)\b/i)?.[1]?.toUpperCase()
    rows.push({
      officialName:text(anchor[2]),
      programUrl:canonicalCatalogUrl(new URL(decode(anchor[1]),catalogUrl).toString()),
      degreeType,
      teachingLanguage:code==='EN'?['English']:code==='NL'?['Dutch']:[],
    })
  }
  return {displayedStart:Number(rangeMatch[1]),displayedEnd:Number(rangeMatch[2]),publishedTotal:Number(rangeMatch[3]),rows}
}
