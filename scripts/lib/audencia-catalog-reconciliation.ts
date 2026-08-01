import { canonicalCatalogUrl } from './catalog-reconciliation'

export type AudenciaUndergraduateRow={officialName:string;programUrl:string}

const decode=(value:string)=>value.replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'")
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

export const parseAudenciaUndergraduateCards=(html:string,catalogUrl:string)=>{
  const section=html.match(/<div\s+class=["']TitleBlock-title["'][^>]*>\s*Our[\s\S]*?Bachelor Programs[\s\S]*?(<div\s+class=["']ColumnTextImageBlock[\s\S]*?)<div\s+class=["']SectionBlock["']/i)?.[1]
  if(!section)throw new Error('Audencia: official Our Bachelor Programs section was not found.')
  const cards=[...section.matchAll(/<div\s+class=["']Card\s+-columnImage["'][^>]*>/gi)]
  const rows=cards.map((match,index)=>{
    const body=section.slice(match.index!,cards[index+1]?.index??section.length)
    const name=body.match(/<h3\s+class=["']Card-title["'][^>]*>([\s\S]*?)<\/h3>/i)?.[1]
    const href=body.match(/<div\s+class=["']Card-actions["'][^>]*>[\s\S]*?<a\s+href=["']([^"']+)["']/i)?.[1]
    if(!name||!href)throw new Error('Audencia: one Bachelor Programs card lacks its official name or program URL.')
    return {officialName:text(name),programUrl:canonicalCatalogUrl(new URL(decode(href),catalogUrl).toString())}
  })
  if(rows.length!==2)throw new Error(`Audencia: official Bachelor Programs section changed (${rows.length} cards; expected 2).`)
  const names=new Set(rows.map(row=>row.officialName.toLowerCase()))
  const urls=new Set(rows.map(row=>row.programUrl.toLowerCase()))
  if(names.size!==rows.length||urls.size!==rows.length)throw new Error('Audencia: Bachelor Programs cards contain duplicate names or URLs.')
  return rows
}
