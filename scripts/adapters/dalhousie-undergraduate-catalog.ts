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

type DirectoryRow={name:string;faculty:string;levels:string;features:string;url:string}

const schoolId='catalog-canada-6'
const schoolName='Dalhousie University'
const catalogUrl='https://www.dal.ca/study/programs.html#level=Undergraduate'
const catalogDataUrl='https://www.dal.ca/study/programs/_jcr_content/root/maincontent/main/programfinder.model.json'
const root=process.cwd()

type FinderProgram={name?:string;mappedURL?:string;level?:string;types?:string[];options?:string[];faculties?:Array<{title?:string}>}
type FinderPayload={modelURL?:string;programs?:FinderProgram[]}

const parseDirectory=(json:string):DirectoryRow[]=>{
  const payload=JSON.parse(json) as FinderPayload
  if(payload.modelURL!==catalogDataUrl)throw new Error(`Dalhousie: official finder model identity changed (${payload.modelURL||'missing'}).`)
  const rows=(payload.programs||[]).filter(program=>program.level==='Undergraduate'&&program.mappedURL).map(program=>({url:canonicalCatalogUrl(program.mappedURL!),name:program.name||'',faculty:(program.faculties||[]).map(item=>item.title).filter(Boolean).join(', '),levels:(program.types||[]).join(', '),features:(program.options||[]).join(', ')})).filter(row=>new URL(row.url).pathname.startsWith('/study/programs/undergraduate/'))
  const unique=[...new Map(rows.map(row=>[row.url,row])).values()]
  if(unique.length!==145)throw new Error(`Dalhousie: expected 145 unique current undergraduate-directory rows, received ${unique.length}.`)
  if(unique.some(row=>!row.name||!row.faculty))throw new Error('Dalhousie: one or more official directory rows is missing its program name or faculty field.')
  return unique
}

const main=async()=>{
  const checkedAt=currentHongKongDate()
  const refresh=process.argv.includes('--refresh')
  const html=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/dalhousie/undergraduate-directory.html'),refresh)
  if(!html.includes(catalogDataUrl))throw new Error('Dalhousie: official Explore Programs page no longer references the expected first-party finder model.')
  const json=await readOfficialOrEvidence(catalogDataUrl,resolve(root,'docs/catalog-evidence/dalhousie/programfinder.model.json'),refresh)
  const rows=parseDirectory(json);const records:UndergraduateProgramIdentity[]=[];const exclusions:CatalogExclusion[]=[]
  for(const [index,row] of rows.entries()){
    const bachelor=/(?:^|,\s*)Bachelor(?:,|$)/i.test(row.levels)||/(?:^|,\s*)Entry-to-practice(?:,|$)/i.test(row.levels)
    const namedBachelorMajor=!row.levels&&row.name==='Entrepreneurship (BComm)'&&/(?:^|,\s*)Major(?:,|$)/i.test(row.features)
    if(!bachelor&&!namedBachelorMajor){
      const reason=/Upgrading and Pathways/i.test(row.levels)?'Upgrading or pathway route':/Diploma/i.test(row.levels)?'Diploma without a bachelor award':/(?:^|,\s*)Minor(?:,|$)/i.test(row.features)?'Standalone minor without a bachelor award':'Official undergraduate directory row does not identify a bachelor award'
      exclusions.push({officialName:row.name,url:row.url,reason});continue
    }
    records.push({id:`program-${schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.name,degreeType:namedBachelorMajor?'Bachelor of Commerce major':row.levels,subjectAreas:[...new Set([...catalogSubjectAreas(row.name),...catalogSubjectAreas(row.faculty)])],programUrl:row.url,sourceUrl:catalogUrl,sourceName:'Dalhousie University official complete undergraduate program finder',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact current identity retained from the official finder structured fields. Faculty: ${row.faculty}. Published program features: ${row.features||'none stated'}. Fees and application fields remain separate field-level evidence work.`,canonicalProgramKey:row.url,catalogAcademicYear:'2026 live undergraduate directory',catalogSourceUrl:catalogUrl,campus:'Campus depends on the exact program page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['dal.ca'],catalogAcademicYear:'2026 live undergraduate directory',platform:'Adobe AEM Generic Finder structured undergraduate directory',sourceUrls:[catalogUrl,catalogDataUrl],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Validated that the official Explore Programs page references the first-party AEM finder model, then parsed every Undergraduate record from that model using its explicit schema: program name, faculty, degree level, options and exact URL. Rows explicitly containing Bachelor or Entry-to-practice are accepted; the named Entrepreneurship (BComm) Major is retained as the one official blank-level bachelor exception; pure minors, diploma-only entries and the pre-veterinary pathway carry explicit exclusion reasons.',note:`${rows.length} official undergraduate-directory rows reconciled as ${records.length} exact bachelor or bachelor-major identities plus ${exclusions.length} explicit non-bachelor exclusions and zero unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/dalhousie-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${rows.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved\n`)
}

await main()
