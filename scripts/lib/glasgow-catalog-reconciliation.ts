import { canonicalCatalogUrl } from './catalog-reconciliation'

export type GlasgowDegreeRow={officialName:string;programUrl:string;degreeType:string}

const decode=(value:string)=>value.replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#0*39;|&apos;/gi,"'").replace(/&#8209;|&#8211;|&ndash;/gi,'-')
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

export const parseGlasgowDegreeAZ=(html:string,catalogUrl:string)=>{
  if(!/<title[^>]*>[\s\S]*?2027 Degree programmes A[\s\S]*?Z[\s\S]*?<\/title>/i.test(html))throw new Error('Glasgow: 2027 Degree programmes A-Z title was not found.')
  const rows=new Map<string,GlasgowDegreeRow>()
  for(const match of html.matchAll(/<a[^>]+href=["']([^"']*\/undergraduate\/degrees\/([^"'#?/]+)\/?)['"][^>]*>([\s\S]*?)<\/a>/gi)){
    const programUrl=canonicalCatalogUrl(new URL(decode(match[1]),catalogUrl).toString())
    if(programUrl===canonicalCatalogUrl(catalogUrl))continue
    const officialName=text(match[3])
    if(!officialName)continue
    const award=officialName.match(/\[([^\]]+)\]\s*$/)?.[1]
    if(!award)throw new Error(`Glasgow: degree row lacks an official award label: ${officialName}.`)
    const current=rows.get(programUrl)
    if(current&&current.officialName!==officialName)throw new Error(`Glasgow: conflicting names for ${programUrl}: ${current.officialName} / ${officialName}.`)
    rows.set(programUrl,{officialName,programUrl,degreeType:award})
  }
  const result=[...rows.values()]
  if(result.length!==139)throw new Error(`Glasgow: 2027 A-Z changed (${result.length}; expected 139 unique course pages).`)
  return result
}
