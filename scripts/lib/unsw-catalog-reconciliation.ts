import { canonicalCatalogUrl, normalizeCatalogText } from './catalog-reconciliation'

export type UnswBrowserCatalogRow={
  officialName:string
  primaryUrl?:string
  programUrl:string
  faculty?:string
  summary?:string
  detailItems?:string[]
  page:number
}

export type UnswBrowserCatalogEvidence={
  sourceUrl:string
  endpoint:string
  query:Record<string,string|number>
  officialTotal:number
  checkedAt:string
  pages:number
  records:UnswBrowserCatalogRow[]
}

const stripSearch=(value:string)=>{
  const url=new URL(canonicalCatalogUrl(value))
  url.search=''
  return url.toString().replace(/\/$/,'')
}

export const canonicalUnswProgramUrl=stripSearch
export const canonicalUnswProgramName=(value:string)=>value.replace(/\s*\|\s*UNSW Sydney\s*$/i,'').replace(/\s+/g,' ').trim()

export const reconcileUnswBrowserCatalog=(evidence:UnswBrowserCatalogEvidence)=>{
  if(evidence.officialTotal!==evidence.records.length)throw new Error(`UNSW: official Undergraduate total ${evidence.officialTotal} does not equal the ${evidence.records.length} cached browser rows.`)
  const expectedPages=Math.ceil(evidence.officialTotal/10)
  if(evidence.pages!==expectedPages)throw new Error(`UNSW: expected ${expectedPages} official pages but evidence declares ${evidence.pages}.`)
  const seenPages=new Set(evidence.records.map(record=>record.page))
  for(let page=1;page<=expectedPages;page+=1)if(!seenPages.has(page))throw new Error(`UNSW: official page ${page} is absent from cached evidence.`)
  const rowsByUrl=new Map<string,UnswBrowserCatalogRow>()
  for(const row of evidence.records){
    const officialName=canonicalUnswProgramName(row.officialName)
    const programUrl=canonicalUnswProgramUrl(row.programUrl)
    if(!officialName||!programUrl)throw new Error('UNSW: an official result is missing its exact title or program URL.')
    const hostname=new URL(programUrl).hostname.replace(/^www\./,'')
    if(hostname!=='unsw.edu.au')throw new Error(`UNSW: canonical detail URL is outside the official UNSW domain: ${programUrl}`)
    if(!new URL(programUrl).pathname.startsWith('/study/undergraduate/'))throw new Error(`UNSW: filtered row is outside the exact undergraduate detail namespace: ${programUrl}`)
    if(rowsByUrl.has(programUrl))throw new Error(`UNSW: duplicate exact program URL in official results: ${programUrl}`)
    rowsByUrl.set(programUrl,{...row,officialName,programUrl})
  }
  if(rowsByUrl.size!==evidence.officialTotal)throw new Error(`UNSW: ${evidence.officialTotal} official rows collapsed to ${rowsByUrl.size} exact URLs.`)
  return [...rowsByUrl.values()].sort((left,right)=>left.page-right.page||normalizeCatalogText(left.officialName).localeCompare(normalizeCatalogText(right.officialName)))
}
