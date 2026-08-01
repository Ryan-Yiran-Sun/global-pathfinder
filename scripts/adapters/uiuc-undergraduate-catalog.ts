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
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'

const schoolId='uiuc'
const schoolName='University of Illinois Urbana-Champaign'
const catalogUrl='https://myillini.illinois.edu/Programs'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/uiuc/current-undergraduate-admissions-majors.html')
const auditPath=resolve(process.cwd(),'docs/uiuc-undergraduate-catalog-audit.json')
const expectedRows=193

const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'")
  .replace(/&#x([0-9a-f]+);/gi,(_match,code:string)=>String.fromCodePoint(Number.parseInt(code,16)))
  .replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())
const credential=(code:string)=>{
  const endings:[RegExp,string][]=[[/BSLA$/,'BSLAS'],[/BSAG$/,'BS'],[/BMUS$/,'BM'],[/BALA$/,'BALAS'],[/BASA$/,'BA'],[/BFAS$/,'BFA'],[/BARCH$/,'BArch'],[/BLSU$/,'BLS'],[/BMA$/,'BMA'],[/BFA$/,'BFA'],[/BME$/,'BME'],[/BLA$/,'BLA'],[/BSW$/,'BSW'],[/BAU$/,'BA'],[/BS$/,'BS'],[/BA$/,'BA']]
  return endings.find(([pattern])=>pattern.test(code))?.[1]||'Undergraduate admission major'
}

const main=async()=>{
  const checkedAt=currentHongKongDate()
  const html=await readOfficialOrEvidence(catalogUrl,evidencePath,process.argv.includes('--refresh'),{minLength:85_000,timeoutMs:90_000})
  if(!/<title>Majors, Illinois Undergraduate Admissions<\/title>/i.test(html)||!/<h1>Majors<\/h1>/i.test(html))throw new Error(`${schoolName}: official Undergraduate Admissions Majors directory boundary not found.`)
  const rows=[...html.matchAll(/<a class=["']major-link majorItem ([^"']*)["'] href=["'](\/Programs\/MajorDetail\/[^"'?#]+)["']>([\s\S]*?)<\/a>/gi)].map(match=>({
    classNames:match[1],
    code:decode(match[2].split('/').at(-1)||''),
    url:canonicalCatalogUrl(new URL(match[2],catalogUrl).toString()),
    officialName:text(match[3]),
  }))
  if(rows.length!==expectedRows)throw new Error(`${schoolName}: expected ${expectedRows} official admissions-major rows, found ${rows.length}.`)
  if(new Set(rows.map(row=>row.url.toLowerCase())).size!==expectedRows||new Set(rows.map(row=>row.officialName.toLowerCase())).size!==expectedRows)throw new Error(`${schoolName}: official major URLs or names are not unique.`)

  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,row] of rows.entries()){
    const undeclared=/Undeclared$/i.test(row.officialName)
    const genericSecondary=row.code==='SE'&&row.officialName==='Secondary Education'
    if(undeclared||genericSecondary){
      exclusions.push({officialName:row.officialName,url:row.url,reason:undeclared?'Official admissions option is an undeclared entry pathway and not a completed degree identity.':'Official detail page identifies this generic Secondary Education entry as a minor/component pursued through a separate content major, not a standalone degree.'})
      continue
    }
    const collegeClass=row.classNames.match(/\bcoll-(\d+)\b/)?.[1]
    records.push({
      id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,
      schoolId,officialName:row.officialName,degreeType:credential(row.code),subjectAreas:catalogSubjectAreas(row.officialName),
      programUrl:row.url,sourceUrl:catalogUrl,sourceName:'Illinois Undergraduate Admissions official Majors directory',checkedAt,
      status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.995,
      note:`Exact current school-leaver application identity retained from the complete official admissions Majors directory.${collegeClass?` Official directory college classification: ${collegeClass}.`:''} Where the admissions route does not encode a single award, the degree type remains Undergraduate admission major rather than being inferred.`,
      canonicalProgramKey:row.url,catalogAcademicYear:`Live official admissions directory checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Urbana-Champaign',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current',
    })
  }
  const result:CatalogReconciliation={
    schoolId,schoolName,catalogUrl,expectedDomains:['myillini.illinois.edu'],catalogAcademicYear:`Live official admissions directory checked ${checkedAt}`,
    platform:'Illinois Undergraduate Admissions server-rendered complete Majors directory',sourceUrls:[catalogUrl,...rows.map(row=>row.url)],checkedAt,
    discoveredCount:expectedRows,records,exclusions,unresolved:[],
    methodology:'Enumerated every server-rendered major link in the official Illinois Undergraduate Admissions Majors directory and asserted 193 unique names and exact official URLs. Degree-bearing and direct school-leaver application identities are retained. Six explicitly named undeclared entry pathways and the generic Secondary Education minor/component route are explicit exclusions; named teaching degree routes remain included.',
    note:`${expectedRows} official admissions-major rows = ${records.length} verified undergraduate application identities + ${exclusions.length} explicit non-degree pathway exclusions + 0 unresolved.`,
  }
  await writeCatalogAudit(auditPath,result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${expectedRows} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
