import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../src/types'
import { currentHongKongDate, importCatalogReconciliation, writeCatalogAudit, type CatalogReconciliation } from './lib/catalog-reconciliation'
import { updateJsonAtomic } from './lib/atomic-json'

type InstitutionRecord={name:string;country:string;matchedName:string;aliases:string[];officialHomepage:string;finalUrl:string;city:string;administrativeRegion:string;countryCode:string;rorId:string;openAlexId:string;registryUrl:string;checkedAt:string;websiteStatus:string;httpStatus?:number;accessEvidence:Array<{url:string;role:string;status:string;httpStatus?:number;checkedAt:string}>;confidence:number;matchMethod:string;note:string}
type InstitutionSnapshot={generatedAt:string;checkedAt:string;source:string;sourceUrl:string;methodology:string;records:InstitutionRecord[];unresolved:unknown[]}
type IdentitySnapshot={records:UndergraduateProgramIdentity[];catalogs?:ProgramCatalogCoverage[]}
type PlatformRecord={schoolId:string;status:string;family:string|null}
type PlatformSnapshot={generatedAt:string;checkedAt:string;methodology:string;summary:Record<string,unknown>;records:PlatformRecord[]}

const root=process.cwd()
const schoolId='catalog-australia-23'
const successorSchoolId='catalog-australia-4'
const sourceUrl='https://adelaide.edu.au/'
const checkedAt=currentHongKongDate()
const evidencePath=resolve(root,'docs/catalog-evidence/unisa-merger/adelaide-university-homepage.html')
const institutionPath=resolve(root,'src/data/institutions.verified.json')
const reportPath=resolve(root,'docs/institution-verification-report.json')
const platformPath=resolve(root,'docs/catalog-platform-identification.json')

const fetchEvidence=async()=>{
  try{return await readFile(evidencePath,'utf8')}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error}
  const response=await fetch(sourceUrl,{headers:{'User-Agent':'GlobalPathFinderDataVerifier/1.0'},signal:AbortSignal.timeout(35_000)})
  if(!response.ok)throw new Error(`Adelaide University official homepage HTTP ${response.status}`)
  const html=await response.text()
  await mkdir(dirname(evidencePath),{recursive:true});await writeFile(evidencePath,html,'utf8')
  return html
}

const main=async()=>{
  const html=await fetchEvidence()
  const mergerStatement='Adelaide University is a public Australian university established in 2026 through the merger of the University of Adelaide and the University of South Australia.'
  if(!html.includes(mergerStatement)||!html.includes('https://ror.org/028g18b61'))throw new Error('Official Adelaide University structured identity no longer contains the expected 2026 merger statement and ROR identity.')
  const replacement:InstitutionRecord={name:'University of South Australia',country:'Australia',matchedName:'Adelaide University',aliases:['UniSA','Adelaide University'],officialHomepage:sourceUrl,finalUrl:sourceUrl,city:'Adelaide',administrativeRegion:'South Australia',countryCode:'AU',rorId:'https://ror.org/028g18b61',openAlexId:'',registryUrl:'https://ror.org/028g18b61',checkedAt,websiteStatus:'reachable',httpStatus:200,accessEvidence:[{url:sourceUrl,role:'homepage',status:'reachable',httpStatus:200,checkedAt}],confidence:.99,matchMethod:'official successor structured identity and ROR link',note:`Historical University of South Australia identity mapped to Adelaide University after the official 2026 merger. ${mergerStatement} Current program, fee and admissions data must use Adelaide University; legacy UniSA rankings remain historical publisher evidence.`}
  for(const path of [institutionPath,reportPath])await updateJsonAtomic<InstitutionSnapshot&{summary?:unknown}>(path,snapshot=>{snapshot.records=[...snapshot.records.filter(record=>record.name!=='University of South Australia'),replacement].sort((a,b)=>a.country.localeCompare(b.country)||a.name.localeCompare(b.name));snapshot.generatedAt=new Date().toISOString();snapshot.checkedAt=checkedAt;return snapshot})
  await updateJsonAtomic<PlatformSnapshot>(platformPath,snapshot=>{
    snapshot.records=snapshot.records.filter(record=>record.schoolId!==schoolId)
    const byFamily=snapshot.records.reduce<Record<string,number>>((summary,record)=>{const family=record.family||'unresolved';summary[family]=(summary[family]||0)+1;return summary},{})
    snapshot.summary={institutions:snapshot.records.length,adapterReady:snapshot.records.filter(record=>record.status==='adapter-ready').length,reviewRequired:snapshot.records.filter(record=>record.status==='review-required').length,unresolved:snapshot.records.filter(record=>record.status==='unresolved').length,byFamily,note:'Merged/closed institutions with zero current independent programs are excluded from active catalog-platform dispatch.'}
    snapshot.generatedAt=new Date().toISOString();snapshot.checkedAt=checkedAt
    return snapshot
  })
  const result:CatalogReconciliation={schoolId,schoolName:'University of South Australia',catalogUrl:sourceUrl,expectedDomains:['adelaide.edu.au'],catalogAcademicYear:'2026 successor institution',platform:'Merged historical institution lifecycle evidence',sourceUrls:[sourceUrl],checkedAt,discoveredCount:0,records:[],exclusions:[],unresolved:[],lifecycleStatus:'merged',successorSchoolId,successorName:'Adelaide University',lifecycleSourceUrl:sourceUrl,methodology:'Validated the official Adelaide University structured organization statement and ROR link. University of South Australia ceased to be an independent current program provider when Adelaide University was established in 2026; current program enumeration belongs to the successor entity.',note:'0 current independent UniSA undergraduate identities. Historical ranking evidence remains attached to the historical UniSA entity; no Flinders or successor program, fee or rank is copied across entities.'}
  await writeCatalogAudit(resolve(root,'docs/unisa-merged-institution-catalog-audit.json'),result)
  await importCatalogReconciliation(result)
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as IdentitySnapshot
  if(snapshot.records.some(record=>record.schoolId===schoolId))throw new Error('UniSA merger reconciliation left a current independent program identity behind.')
  process.stdout.write('University of South Australia merger reconciled: 0 current independent programs; successor Adelaide University; historical rankings retained.\n')
}

await main()
