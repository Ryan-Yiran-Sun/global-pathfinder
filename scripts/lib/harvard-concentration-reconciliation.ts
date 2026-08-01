import { canonicalCatalogUrl } from './catalog-reconciliation'

export type HarvardConcentration={
  officialName:string
  degreeType:string
  division:string
  programUrl:string
}

const decode=(value:string)=>value
  .replace(/&nbsp;|&#160;/gi,' ')
  .replace(/&amp;/gi,'&')
  .replace(/&quot;/gi,'"')
  .replace(/&#39;|&apos;/gi,"'")
  .replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
  .replace(/&#x([0-9a-f]+);/gi,(_match,code:string)=>String.fromCodePoint(Number.parseInt(code,16)))
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

export const parseHarvardConcentrations=(html:string,catalogUrl:string)=>{
  const resultCount=Number(html.match(/<span\s+class=["']results["'][^>]*>\s*<strong>(\d+)<\/strong>\s*Results Based on Your Selection/i)?.[1]||0)
  const rows=[...html.matchAll(/<li\s+class=["']c-accordion-item views-row["'][^>]*>([\s\S]*?)<\/li>/gi)].map(match=>{
    const body=match[1]
    const targetId=body.match(/data-targetid=["']([^"']+)["']/i)?.[1]
    const name=body.match(/<span\s+class=["']title["'][^>]*>\s*<span>([\s\S]*?)<\/span>/i)?.[1]
    const degrees=[...body.matchAll(/<span\s+class=["']degree-\d+["'][^>]*>([\s\S]*?)<\/span>/gi)].map(value=>text(value[1]))
    const division=body.match(/<span\s+class=["']division["'][^>]*>([\s\S]*?)<\/span>/i)?.[1]
    if(!targetId||!name||!degrees.length||!division)throw new Error('Harvard: one current concentration row lacks its title, degree, division or accordion target.')
    return {officialName:text(name),degreeType:degrees.join(' / '),division:text(division),programUrl:`${canonicalCatalogUrl(catalogUrl)}#${targetId}`}
  })
  if(resultCount!==49||rows.length!==resultCount)throw new Error(`Harvard: current official result denominator changed (${resultCount} stated; ${rows.length} parsed; expected 49).`)
  const names=new Set(rows.map(row=>row.officialName.toLowerCase()))
  const targets=new Set(rows.map(row=>row.programUrl.toLowerCase()))
  if(names.size!==rows.length||targets.size!==rows.length)throw new Error('Harvard: current concentration rows contain duplicate names or accordion targets.')
  return rows
}
