import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  canonicalCatalogUrl,
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliation,
  readOfficialOrEvidence,
  type CatalogExclusion,
  type CatalogReconciliation,
  type CatalogUnresolved,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'

type ParsedRow={officialName:string;degreeType:string;programUrl:string;canonicalProgramKey?:string;classification:'accepted'|'excluded'|'unresolved';reason?:string}
type Configuration={schoolId:string;schoolName:string;catalogUrl:string;domains:string[];evidencePath:string;auditPath:string;catalogAcademicYear:string;mode:'courseleaf-filter-major'|'program-index'|'credential-details'}

const configurations:Record<string,Configuration>={
  colorado:{schoolId:'catalog-united-states-45',schoolName:'University of Colorado Boulder',catalogUrl:'https://catalog.colorado.edu/programs-a-z/',domains:['catalog.colorado.edu'],evidencePath:'docs/catalog-evidence/colorado-boulder/programs-a-z.html',auditPath:'docs/colorado-boulder-undergraduate-catalog-audit.json',catalogAcademicYear:'2026-27',mode:'courseleaf-filter-major'},
  miami:{schoolId:'catalog-united-states-33',schoolName:'University of Miami',catalogUrl:'https://bulletin.miami.edu/program-index/',domains:['miami.edu'],evidencePath:'docs/catalog-evidence/miami/program-index.html',auditPath:'docs/miami-undergraduate-catalog-audit.json',catalogAcademicYear:'2026-27',mode:'program-index'},
  rice:{schoolId:'catalog-united-states-18',schoolName:'Rice University',catalogUrl:'https://ga.rice.edu/programs-study/departments-programs/',domains:['ga.rice.edu'],evidencePath:'docs/catalog-evidence/rice/departments-programs.html',auditPath:'docs/rice-undergraduate-catalog-audit.json',catalogAcademicYear:'2025-26',mode:'credential-details'},
}

const key=process.argv.find(argument=>argument.startsWith('--institution='))?.slice('--institution='.length)
if(!key||!configurations[key])throw new Error(`Usage: tsx scripts/adapters/courseleaf-complete-undergraduate-directory.ts --institution=${Object.keys(configurations).join('|')}`)
const configuration=configurations[key]

const decode=(value:string)=>value
  .replace(/\\x3c/g,'<').replace(/\\x3e/g,'>').replace(/\\x22/g,'"')
  .replace(/&#8203;|&ZeroWidthSpace;/gi,'').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&')
  .replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&lt;/gi,'<').replace(/&gt;/gi,'>')
  .replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
  .replace(/&#x([0-9a-f]+);/gi,(_match,code:string)=>String.fromCodePoint(Number.parseInt(code,16)))
const text=(value:string)=>decode(value.replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())
const anchor=(value:string,baseUrl:string)=>{
  const match=value.match(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i)
  if(!match)return null
  const decodedHref=decode(match[1]).trim()
  // Miami's official index contains one malformed protocol-relative internal path.
  const href=/^\/\/(?:undergraduate|graduate|law)-academic-programs\//i.test(decodedHref)?decodedHref.slice(1):decodedHref
  const title=match[2].match(/<span[^>]+class=["'][^"']*\btitle\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)?.[1]
  return {url:canonicalCatalogUrl(new URL(href,baseUrl).toString()),label:text(title||match[2])}
}
const tableRows=(body:string)=>[...body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map(match=>[...match[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(cell=>cell[1]))

const parseColorado=(html:string):ParsedRow[]=>{
  if(!/<label\s+for=["']filter_19["']>Majors<\/label>/i.test(html))throw new Error('Colorado: CourseLeaf filter_19 no longer identifies Majors.')
  const items=[...html.matchAll(/<li[^>]+class=["']([^"']*\bitem\b[^"']*)["'][^>]*>([\s\S]*?)<\/li>/gi)]
  if(items.length<500)throw new Error(`Colorado: expected the complete Programs A-Z result set, received ${items.length} rows.`)
  return items.map((match,index)=>{
    const classes=new Set(match[1].split(/\s+/));const found=anchor(match[2],configuration.catalogUrl)
    if(!found)return {officialName:`Programs A-Z row ${index+1}`,degreeType:'Unknown',programUrl:configuration.catalogUrl,classification:'unresolved',reason:'Official CourseLeaf item did not expose a program link.'}
    if(classes.has('filter_19'))return {officialName:found.label,degreeType:found.label.match(/Bachelor of ([^(]+)/i)?.[0]||'Undergraduate Major',programUrl:found.url,classification:'accepted'}
    const reason=classes.has('filter_20')?'Minor':classes.has('filter_21')?'Certificate':classes.has('filter_53')?'Bachelor accelerated master option':classes.has('filter_57')?'Post-baccalaureate program':'Graduate or other non-major catalog row'
    return {officialName:found.label,degreeType:'Non-bachelor catalog row',programUrl:found.url,classification:'excluded',reason}
  })
}

const parseMiami=(html:string):ParsedRow[]=>{
  const body=html.match(/<table[^>]+id=["']tbl_programindex["'][^>]*>[\s\S]*?<tbody>([\s\S]*?)<\/tbody>[\s\S]*?<\/table>/i)?.[1]
  if(!body)throw new Error('Miami: complete Program Index table not found.')
  const rows=tableRows(body)
  if(rows.length<650)throw new Error(`Miami: expected the complete Program Index, received ${rows.length} rows.`)
  return rows.map((cells,index)=>{
    const found=anchor(cells[0]||'',configuration.catalogUrl);const name=found?.label||text(cells[0]||'')||`Program Index row ${index+1}`
    const level=text(cells[2]||'');const plan=text(cells[3]||'')
    if(!found)return {officialName:name,degreeType:plan||'Unknown',programUrl:configuration.catalogUrl,classification:/undergraduate/i.test(level)?'unresolved':'excluded',reason:/undergraduate/i.test(level)?'Undergraduate catalog row has no official program link.':'Non-undergraduate row without a program link.'}
    if(/undergraduate/i.test(level)&&/^(major|co-major)$/i.test(plan)){
      const sharedUrlKey=`${found.url}#program-${catalogSlug(name)}`
      return {officialName:name,degreeType:plan,programUrl:found.url,canonicalProgramKey:sharedUrlKey,classification:'accepted'}
    }
    return {officialName:name,degreeType:plan||level||'Non-bachelor catalog row',programUrl:found.url,classification:'excluded',reason:!(/undergraduate/i.test(level))?`Program Index level: ${level||'not stated'}`:`Program Index plan is ${plan||'not stated'}, not Major or Co-major`}
  })
}

const parseRice=(html:string):ParsedRow[]=>{
  const tables=[...html.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/gi)]
  const details=tables.find(match=>/Academic Credential Details/i.test(text(match[1].slice(0,1200))))
  if(!details)throw new Error('Rice: Academic Credential Details table not found.')
  const rows=tableRows(details[1])
  if(rows.length<350)throw new Error(`Rice: expected the complete Academic Credential Details table, received ${rows.length} rows.`)
  return rows.map((cells,index)=>{
    const level=text(cells[2]||'').replace(/^Level\s+/i,'');const titleCell=cells[3]||'';const name=text(titleCell).replace(/^Program Title\s+/i,'');const degree=text(cells[4]||'').replace(/^Degree\s+/i,'');const curriculum=text(cells[5]||'').replace(/^Curriculum Type\s+/i,'');const found=anchor(decode(titleCell),configuration.catalogUrl)
    const undergraduate=level==='UG'||level==='UP';const bachelor=undergraduate&&/^(Major|Major w\/Major Concentration)$/i.test(curriculum)&&degree!=='-'
    if(bachelor&&!found)return {officialName:name||`Credential row ${index+1}`,degreeType:degree||curriculum,programUrl:configuration.catalogUrl,classification:'unresolved',reason:'Bachelor credential row has no exact official credential URL.'}
    if(bachelor&&found)return {officialName:name||found.label,degreeType:degree,programUrl:found.url,classification:'accepted'}
    return {officialName:name||`Credential row ${index+1}`,degreeType:degree||curriculum||level,programUrl:found?.url||configuration.catalogUrl,classification:'excluded',reason:undergraduate?`Undergraduate curriculum type ${curriculum||'not stated'} is not a bachelor major`:`Credential level ${level||'not stated'} is not undergraduate`}
  })
}

const main=async()=>{
  const checkedAt=currentHongKongDate();const html=await readOfficialOrEvidence(configuration.catalogUrl,resolve(process.cwd(),configuration.evidencePath),process.argv.includes('--refresh'))
  if(!/courseleaf/i.test(html))throw new Error(`${key}: official page no longer exposes a CourseLeaf catalog identity.`)
  const parsed=configuration.mode==='courseleaf-filter-major'?parseColorado(html):configuration.mode==='program-index'?parseMiami(html):parseRice(html)
  const records:UndergraduateProgramIdentity[]=[];const exclusions:CatalogExclusion[]=[];const unresolved:CatalogUnresolved[]=[]
  const identityKeys=new Set<string>()
  for(const [index,row] of parsed.entries()){
    if(row.classification==='excluded'){exclusions.push({officialName:row.officialName,url:row.programUrl,reason:row.reason||'Explicit non-bachelor catalog row'});continue}
    if(row.classification==='unresolved'){unresolved.push({officialName:row.officialName,url:row.programUrl,reason:row.reason||'Catalog row requires review'});continue}
    const canonicalKey=row.canonicalProgramKey||row.programUrl;const identityKey=canonicalKey.toLowerCase()
    if(identityKeys.has(identityKey))throw new Error(`${key}: duplicate accepted program identity ${row.officialName} (${canonicalKey}).`)
    identityKeys.add(identityKey)
    records.push({id:`program-${configuration.schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId:configuration.schoolId,officialName:row.officialName,degreeType:row.degreeType,subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:configuration.catalogUrl,sourceName:`${configuration.schoolName} official complete undergraduate directory`,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current undergraduate identity retained from an official institution-wide CourseLeaf enumeration. Fee and application fields remain separate evidence work.',canonicalProgramKey:canonicalKey,catalogAcademicYear:configuration.catalogAcademicYear,catalogSourceUrl:configuration.catalogUrl,campus:'Main campus unless exact program page states otherwise',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId:configuration.schoolId,schoolName:configuration.schoolName,catalogUrl:configuration.catalogUrl,expectedDomains:configuration.domains,catalogAcademicYear:configuration.catalogAcademicYear,platform:`CourseLeaf ${configuration.mode}`,sourceUrls:[configuration.catalogUrl],checkedAt,discoveredCount:parsed.length,records,exclusions,unresolved,methodology:`Parsed the complete official CourseLeaf ${configuration.mode} enumeration, asserted its named table/filter boundary and classified every official row. Exact undergraduate majors are accepted; every other row has an explicit exclusion reason; missing links or unknown undergraduate row shapes remain unresolved.`,note:`${parsed.length} official rows reconciled as ${records.length} exact undergraduate identities plus ${exclusions.length} explicit exclusions and ${unresolved.length} unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),configuration.auditPath),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${configuration.schoolName}: ${parsed.length} = ${records.length} verified + ${exclusions.length} excluded + ${unresolved.length} unresolved (${configuration.catalogAcademicYear}).\n`)
}

await main()
