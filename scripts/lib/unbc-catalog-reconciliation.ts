import { canonicalCatalogUrl, normalizeCatalogText } from './catalog-reconciliation'

export type UnbcProgramRow={
  officialName:string
  degreeType:string
  programUrl:string
  campus:string
}

const decode=(value:string)=>value
  .replace(/&nbsp;|&#160;/gi,' ')
  .replace(/&amp;/gi,'&')
  .replace(/&quot;/gi,'"')
  .replace(/&#39;|&apos;/gi,"'")
  .replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
  .replace(/&#x([0-9a-f]+);/gi,(_match,code:string)=>String.fromCodePoint(Number.parseInt(code,16)))
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

export const parseUnbcProgramDirectory=(html:string,baseUrl:string)=>[...html.matchAll(
  /<span\s+class=["'][^"']*\bgrid-table--row\b[^"']*["'][^>]*>\s*<span\s+class=["']program["'][^>]*>\s*<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>\s*<\/span>\s*<span\s+class=["']degree["'][^>]*>([\s\S]*?)<\/span>\s*<span\s+class=["']campus["'][^>]*>([\s\S]*?)<\/span>\s*<\/span>/gi,
)].map(match=>({
  programUrl:canonicalCatalogUrl(new URL(decode(match[1]),baseUrl).toString()),
  officialName:text(match[2]),
  degreeType:text(match[3]),
  campus:text(match[4]),
}))

const rowKey=(row:UnbcProgramRow)=>[
  normalizeCatalogText(row.officialName),
  normalizeCatalogText(row.degreeType),
  normalizeCatalogText(row.campus),
  row.programUrl.toLowerCase(),
].join('::')

export const reconcileUnbcDirectoryViews=(degreeRows:UnbcProgramRow[],programRows:UnbcProgramRow[])=>{
  if(degreeRows.length<40||programRows.length<40)throw new Error(`UNBC: official directory unexpectedly collapsed (${degreeRows.length} degree-view rows; ${programRows.length} program-view rows).`)
  const degreeKeys=new Set(degreeRows.map(rowKey))
  const programKeys=new Set(programRows.map(rowKey))
  if(degreeKeys.size!==degreeRows.length)throw new Error(`UNBC: degree view contains ${degreeRows.length-degreeKeys.size} duplicate rows.`)
  if(programKeys.size!==programRows.length)throw new Error(`UNBC: program view contains ${programRows.length-programKeys.size} duplicate rows.`)
  const missingFromProgram=[...degreeKeys].filter(key=>!programKeys.has(key))
  const missingFromDegree=[...programKeys].filter(key=>!degreeKeys.has(key))
  if(missingFromProgram.length||missingFromDegree.length)throw new Error(`UNBC: official degree/program views disagree (${missingFromProgram.length} missing from program view; ${missingFromDegree.length} missing from degree view).`)
  return [...programRows].sort((left,right)=>left.officialName.localeCompare(right.officialName)||left.degreeType.localeCompare(right.degreeType)||left.campus.localeCompare(right.campus))
}
