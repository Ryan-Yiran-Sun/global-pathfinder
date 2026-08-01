import { canonicalCatalogUrl } from './catalog-reconciliation'

export type PolyUAudience='jupas'|'non-jupas'|'non-jupas-ad-hd'|'international'
export type PolyUProgrammeRow={
  audience:PolyUAudience
  officialName:string
  chineseName:string
  programmeCode:string
  entryDescription:string
  studyModeAndDuration:string
  programUrl:string
}

const decode=(value:string)=>value
  .replace(/&nbsp;|&#160;|&#x0*a0;/gi,' ')
  .replace(/&amp;/gi,'&')
  .replace(/&quot;/gi,'"')
  .replace(/&#0*39;|&#x0*27;|&apos;/gi,"'")
  .replace(/&rsquo;|&#x2019;|&#8217;/gi,'’')
  .replace(/&ndash;|&#x2013;|&#8211;/gi,'–')
  .replace(/&mdash;|&#x2014;|&#8212;/gi,'—')

const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())
const normalizeOfficialName=(value:string)=>value.replace(/\s*\/\s*/g,' / ').replace(/\s+/g,' ').trim()

export const parsePolyUProgrammePage=(html:string,pageUrl:string,audience:PolyUAudience)=>{
  if(!/<title[^>]*>[\s\S]*?Programme A-Z[\s\S]*?Hong Kong Polytechnic University[\s\S]*?<\/title>/i.test(html))throw new Error(`PolyU ${audience}: official Programme A-Z title was not found.`)
  const rows:PolyUProgrammeRow[]=[]
  for(const match of html.matchAll(/<a class=["']programme["'] href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
    const body=match[2]
    const codeAndEntry=text(body.match(/class=["']programmes-code-and-entry-description["'][^>]*>([\s\S]*?)<\/div>/i)?.[1]||'')
    const [programmeCode,...entryParts]=codeAndEntry.split('|').map(part=>part.trim())
    const titles=[...body.matchAll(/class=["']chinese-title["'][^>]*>([\s\S]*?)<\/div>/gi)].map(title=>text(title[1]))
    const officialName=normalizeOfficialName(titles[0]||'')
    if(!programmeCode||!officialName)throw new Error(`PolyU ${audience}: programme card is missing its code or English official title.`)
    rows.push({audience,officialName,chineseName:titles[1]||'',programmeCode,entryDescription:entryParts.join(' | '),studyModeAndDuration:text(body.match(/class=["']study-mode-and-duration["'][^>]*>([\s\S]*?)<\/div>/i)?.[1]||''),programUrl:canonicalCatalogUrl(new URL(decode(match[1]),pageUrl).toString())})
  }
  return {rows,nextUrl:html.match(/<a class=["']button["'] href=["']([^"']+)["'][^>]*rel=["']next["'][^>]*>\s*Show More\s*<\/a>/i)?.[1]||null}
}

export const reconcilePolyUAudienceRows=(rows:PolyUProgrammeRow[])=>{
  const expectedAudienceCounts:Record<PolyUAudience,number>={'jupas':46,'non-jupas':46,'non-jupas-ad-hd':57,'international':46}
  for(const [audience,expected] of Object.entries(expectedAudienceCounts) as Array<[PolyUAudience,number]>) {
    const audienceRows=rows.filter(row=>row.audience===audience)
    if(audienceRows.length!==expected)throw new Error(`PolyU ${audience}: official row count changed (${audienceRows.length}; expected ${expected}).`)
    if(new Set(audienceRows.map(row=>row.programmeCode)).size!==expected)throw new Error(`PolyU ${audience}: programme codes are not unique within the official audience directory.`)
  }
  if(rows.length!==195)throw new Error(`PolyU: official audience-row denominator changed (${rows.length}; expected 195).`)

  const mainstream=rows.filter(row=>row.audience!=='non-jupas-ad-hd')
  const mainstreamCodes=new Set(mainstream.map(row=>row.programmeCode))
  if(mainstreamCodes.size!==46)throw new Error(`PolyU: mainstream applicant routes no longer reconcile to 46 programme codes (${mainstreamCodes.size}).`)
  for(const programmeCode of mainstreamCodes){
    const mirrors=mainstream.filter(row=>row.programmeCode===programmeCode)
    if(mirrors.length!==3||new Set(mirrors.map(row=>row.audience)).size!==3)throw new Error(`PolyU ${programmeCode}: JUPAS, Non-JUPAS and International mirrors are incomplete.`)
    if(new Set(mirrors.map(row=>normalizeOfficialName(row.officialName))).size!==1)throw new Error(`PolyU ${programmeCode}: official titles differ across applicant mirrors.`)
  }

  const international=rows.filter(row=>row.audience==='international')
  const advancedStanding=rows.filter(row=>row.audience==='non-jupas-ad-hd')
  const accepted=[...international,...advancedStanding]
  if(new Set(accepted.map(row=>row.programmeCode)).size!==103)throw new Error('PolyU: accepted programme-code denominator changed; expected 103 distinct route-aware identities.')
  const excluded=mainstream.filter(row=>row.audience!=='international')
  if(excluded.length!==92)throw new Error(`PolyU: applicant-mirror exclusion count changed (${excluded.length}; expected 92).`)
  return {accepted,excluded}
}
