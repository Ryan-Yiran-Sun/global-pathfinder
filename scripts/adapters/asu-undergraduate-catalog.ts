import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl,catalogSlug,catalogSubjectAreas,currentHongKongDate,importCatalogReconciliation,readOfficialOrEvidence,type CatalogExclusion,type CatalogReconciliation,writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='asu',schoolName='Arizona State University',catalogUrl='https://degrees.asu.edu/bachelors/major-list/letter/all',expectedCount=491
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/asu/all-undergraduate-degrees.html'),auditPath=resolve(process.cwd(),'docs/asu-undergraduate-catalog-audit.json')
const decode=(v:string)=>v.replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&#(\d+);/g,(_m,c:string)=>String.fromCodePoint(Number(c))).replace(/&#x([0-9a-f]+);/gi,(_m,c:string)=>String.fromCodePoint(Number.parseInt(c,16)))
const text=(v:string)=>decode(v.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

const main=async()=>{
  const checkedAt=currentHongKongDate(),html=await readOfficialOrEvidence(catalogUrl,evidencePath,process.argv.includes('--refresh'),{minLength:6_000_000,timeoutMs:120_000})
  if(!/<title>Bachelor's Search Results \| Degree Search \| ASU<\/title>/i.test(html)||!/<h2>Explore Undergraduate Degrees by Title<\/h2>/i.test(html))throw new Error(`${schoolName}: official all-undergraduate directory boundary not found.`)
  const blocks=[...html.matchAll(/<tr class="majorSummaryDivDesktop_[\s\S]*?<\/tr>/g)].map(match=>match[0])
  if(blocks.length!==expectedCount)throw new Error(`${schoolName}: expected ${expectedCount} degree rows, found ${blocks.length}.`)
  const records:UndergraduateProgramIdentity[]=[],exclusions:CatalogExclusion[]=[],urls=new Set<string>()
  for(const [index,block] of blocks.entries()){
    const anchor=block.match(/<a class="majorUrl[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/)
    if(!anchor)throw new Error(`${schoolName}: row ${index+1} missing exact program link.`)
    const programUrl=canonicalCatalogUrl(new URL(anchor[1],catalogUrl).toString()),key=programUrl.toLowerCase()
    if(urls.has(key))throw new Error(`${schoolName}: duplicate program URL ${programUrl}`);urls.add(key)
    const degree=text(block.match(/<td class="degree botBorder">([\s\S]*?)<\/td>/)?.[1]||'')
    const name=text(anchor[2]).replace(degree?new RegExp(`,\\s*${degree.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}$`):/$^/,'').trim()
    const campuses=[...new Set([...block.matchAll(/class="ttCampus[^>]*title="([^"]+)"/g)].map(match=>match[1].replace(/ campus$/i,'')))]
    const unitSection=block.match(/<span class="mobile-program-row-label">Offered by<\/span>([\s\S]*?)<div class="mobile-tag-row"/i)?.[1]||''
    const unit=text(unitSection).replace(/\s+[A-Z]{3}(?:\s|$).*$/,'').trim()
    if(!degree){exclusions.push({officialName:name,url:programUrl,reason:/Honors College/i.test(name)?'Official directory entry is an honors college affiliation, not a degree identity.':/Prelaw/i.test(name)?'Official directory entry is a pre-professional interest, not a bachelor degree.':'Official directory entry is an exploratory or undeclared pathway with no bachelor award.'});continue}
    records.push({id:`program-${schoolId}-${catalogSlug(name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:name,degreeType:degree,subjectAreas:catalogSubjectAreas(name),programUrl,sourceUrl:catalogUrl,sourceName:'ASU Degree Search official View all undergraduate degrees',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.999,note:`Exact undergraduate degree identity retained from the complete official Degree Search result set. Published location(s): ${campuses.join(', ')||'see exact page'}.${unit?` Offered by ${unit}.`:''}`,canonicalProgramKey:programUrl,catalogAcademicYear:`Live Degree Search checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:campuses.join(', ')||'See exact page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:campuses.some(c=>/Online|Local/i.test(c))?'hybrid':'on-campus',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['degrees.asu.edu'],catalogAcademicYear:`Live Degree Search checked ${checkedAt}`,platform:'ASU server-rendered View all undergraduate degrees directory',sourceUrls:[catalogUrl,...[...urls]],checkedAt,discoveredCount:expectedCount,records,exclusions,unresolved:[],methodology:'Enumerated every server-rendered result row in the official ASU Degree Search View all undergraduate degrees page, asserted 491 unique exact URLs, retained every row with a published bachelor credential, and explicitly excluded the twelve no-award exploratory, honors and prelaw pathways.',note:`${expectedCount} official undergraduate-directory rows = ${records.length} verified bachelor identities + ${exclusions.length} explicit non-degree pathway exclusions + 0 unresolved.`}
  await writeCatalogAudit(auditPath,result);if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result);process.stdout.write(`${schoolName}: ${expectedCount} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
