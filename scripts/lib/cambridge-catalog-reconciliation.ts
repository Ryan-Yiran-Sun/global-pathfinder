import { canonicalCatalogUrl } from './catalog-reconciliation'

export type CambridgeCourseRow={officialName:string;programUrl:string;degreeType:string}

const decode=(value:string)=>value.replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#0*39;|&apos;/gi,"'")
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

export const parseCambridge2027Courses=(html:string,catalogUrl:string)=>{
  if(!/<title[^>]*>\s*Courses for 2027 entry\s*\|\s*Undergraduate Study\s*<\/title>/i.test(html))throw new Error('Cambridge: 2027 entry course-directory title was not found.')
  const rows=new Map<string,CambridgeCourseRow>()
  for(const match of html.matchAll(/<a[^>]+href=["']([^"']*\/courses\/([^"'#?/]+)\/?)['"][^>]*>([\s\S]*?)<\/a>/gi)){
    const officialName=text(match[3])
    if(!/(?:BA \(Hons\)|MArch|MEng|MDes|MMath|MB and BChir|MSci|VetMB)$/i.test(officialName))continue
    const programUrl=canonicalCatalogUrl(new URL(decode(match[1]),catalogUrl).toString().replace(/^http:/,'https:'))
    const degreeType=officialName.split(',').slice(1).join(',').trim()
    if(!degreeType)throw new Error(`Cambridge: course row lacks an official award label: ${officialName}.`)
    const current=rows.get(programUrl)
    if(current&&current.officialName!==officialName)throw new Error(`Cambridge: conflicting names for ${programUrl}: ${current.officialName} / ${officialName}.`)
    rows.set(programUrl,{officialName,programUrl,degreeType})
  }
  const result=[...rows.values()]
  if(result.length!==32)throw new Error(`Cambridge: 2027 course list changed (${result.length}; expected 32 degree courses).`)
  return result
}
