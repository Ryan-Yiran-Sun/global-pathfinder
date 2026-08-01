import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, type CatalogUnresolved, writeCatalogAudit } from '../lib/catalog-reconciliation'

type EvidenceRow={name:string;href:string;classification?:string;reason?:string}
type EvidenceSnapshot={catalogUrl:string;catalogAcademicYear:string;discoveredCount:number;rows:EvidenceRow[]}
const schoolId='purdue'
const schoolName='Purdue University'
const catalogUrl='https://catalog.purdue.edu/content.php?catoid=19&navoid=25484'
const evidenceDirectory=resolve(process.cwd(),'docs/catalog-evidence/purdue')
const htmlEvidencePath=resolve(evidenceDirectory,'2026-27-undergraduate-programs.html')
const rowEvidencePath=resolve(evidenceDirectory,'2026-27-undergraduate-programs.json')
const auditPath=resolve(process.cwd(),'docs/purdue-undergraduate-catalog-audit.json')
const checkedAt=currentHongKongDate()
const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&#0*39;|&#x0*27;/gi,"'").replace(/&quot;/gi,'"').replace(/&nbsp;|&#160;/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
const bachelorSuffix=/,\s*(BA|BFA|BS|BSE|BSAAE|BSAGE|BSBE|BSBME|BSCE|BSCH|BSCHE|BSCMPE|BSCNE|BSEE|BSEEE|BSFOR|BSIE|BSLA|BSME|BSMSPE|BSMSE|BSN|BSNE|BSVN)(?:\s*\([^)]*\))?$/i
const degreeType=(name:string)=>`Bachelor degree (${name.match(bachelorSuffix)?.[1]?.toUpperCase()||'bachelor'})`
const exclusionReason=(name:string)=>{
  if(/\bminor\b/i.test(name))return 'Minor, not a bachelor degree identity'
  if(/\bcertificate\b/i.test(name))return 'Certificate, not a bachelor degree identity'
  if(/(?:^|[ :(])pre[- ]/i.test(name)||/First Year|First-Year/i.test(name))return 'Pre-major or first-year pathway, not an awarded bachelor identity'
  if(/\bCODO\b/i.test(name))return 'Change-of-degree objective requirements, not an awarded program'
  if(/,\s*(?:AAS|AS)(?:\s*\([^)]*\))?$/i.test(name))return 'Associate degree, outside bachelor identity scope'
  if(/\(GR\)|Graduate Certificate|Graduate Minor/i.test(name))return 'Graduate-level pathway, not a bachelor degree identity'
  if(/(?:,\s*(?:MS|MA|MFA|MBA|MSED|MSE|PHD|DNP|DVM|DAUD|EDS|DS|DTECH|DEng|MAT|MBT|MHA|MNE|MPH|MS[A-Z]+|MSE[A-Z]+|Pharm\.D)\b|\bmaster|\bdoctor)/i.test(name))return 'Graduate or professional degree, not a bachelor degree identity'
  if(/Concentration/i.test(name))return 'Concentration without a bachelor award in the official row'
  return 'Non-awarded or support pathway without a bachelor credential suffix'
}
const extractRows=(html:string)=>[...html.matchAll(/<a[^>]+href=["']([^"']*preview_program\.php[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)].map(match=>({href:canonicalCatalogUrl(new URL(decode(match[1]),catalogUrl).toString()),name:decode(match[2])}))

const loadRows=async(refresh:boolean)=>{
  if(!refresh){
    try{
      const evidence=JSON.parse(await readFile(rowEvidencePath,'utf8')) as EvidenceSnapshot
      const rows=[...new Map(evidence.rows.map(row=>[canonicalCatalogUrl(row.href),{name:row.name,href:canonicalCatalogUrl(row.href)}])).values()]
      if(rows.length!==evidence.discoveredCount)throw new Error(`Purdue saved row evidence invariant failed: ${rows.length}/${evidence.discoveredCount}.`)
      return rows
    }catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error}
  }
  const html=await readOfficialOrEvidence(catalogUrl,htmlEvidencePath,refresh)
  const rows=[...new Map(extractRows(html).map(row=>[row.href,row])).values()]
  if(rows.length<900)throw new Error(`Purdue official HTML exposed only ${rows.length} unique rows; use the browser-maintained full row snapshot rather than importing a partial DOM response.`)
  await writeFile(rowEvidencePath,`${JSON.stringify({schoolId,catalogUrl,catalogAcademicYear:'2026–27',checkedAt,discoveredCount:rows.length,rows},null,2)}\n`,'utf8')
  return rows
}

const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  const importSnapshot=!process.argv.includes('--audit-only')
  const rows=await loadRows(refresh)
  if(rows.length!==959)throw new Error(`Purdue catalog structure changed: expected the audited 959 official rows; found ${rows.length}.`)
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  const unresolved:CatalogUnresolved[]=[]
  for(const [index,row] of rows.entries()){
    if(bachelorSuffix.test(row.name)){
      records.push({id:`program-purdue-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.name,degreeType:degreeType(row.name),subjectAreas:catalogSubjectAreas(row.name),programUrl:row.href,sourceUrl:catalogUrl,sourceName:'Purdue University official Undergraduate Programs List',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.98,note:'Exact bachelor-level identity retained from Purdue current catalog using an explicit awarded bachelor degree-code suffix. The official list also contains non-bachelor rows, all of which are separately reconciled in the audit.',canonicalProgramKey:row.href,catalogAcademicYear:'2026–27',catalogSourceUrl:catalogUrl,campus:'West Lafayette or Indianapolis; confirm on exact program page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'})
    }else exclusions.push({officialName:row.name,url:row.href,reason:exclusionReason(row.name)})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['catalog.purdue.edu'],catalogAcademicYear:'2026–27',platform:'Purdue Acalog Undergraduate Programs List',sourceUrls:[catalogUrl],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved,methodology:'Reconciled all 959 unique rows exposed by Purdue current Undergraduate Programs List. A row is accepted only when its exact official title ends in a Purdue bachelor award code; minors, certificates, associate degrees, pre-major/first-year pathways, graduate/professional degrees, CODO pages and non-awarded concentrations are explicitly excluded.',note:`The official page title says Undergraduate Programs List but mixes credential levels. ${records.length} exact bachelor-coded identities were retained and ${exclusions.length} non-bachelor/support rows were explicitly excluded; unresolved count is ${unresolved.length}.`}
  await writeCatalogAudit(auditPath,result)
  if(importSnapshot)await importCatalogReconciliation(result)
  process.stdout.write(`Purdue catalog complete: ${records.length} exact bachelor identities + ${exclusions.length} explicit exclusions = ${rows.length} official rows.\n`)
}

await main()
