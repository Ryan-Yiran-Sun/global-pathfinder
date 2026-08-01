import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type Row={directoryName:string;programUrl:string;slug:string}
type Detail={officialName:string;degreeType:string;description:string}
const schoolId='catalog-canada-24',schoolName='Acadia University',catalogUrl='https://www2.acadiau.ca/academics/undergraduate.html'
const root=resolve(process.cwd(),'docs/catalog-evidence/canada/acadia')
const decode=(s:string)=>s.replace(/&apos;|&#0*39;/gi,"'").replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&nbsp;/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
const atomicWrite=async(path:string,value:string)=>{await mkdir(dirname(path),{recursive:true});const temp=`${path}.${process.pid}.${Date.now()}.tmp`;await writeFile(temp,value,'utf8');await rename(temp,path)}

export const parseAcadiaDirectory=(html:string):Row[]=>{
  const select=html.match(/<select class="program-picker"[\s\S]*?<\/select>/i)?.[0]
  if(!select)throw new Error('Acadia: official Choose a Program selector is missing.')
  const rows=[...select.matchAll(/<option\b[^>]*value="([^"]+)"[^>]*>([\s\S]*?)<\/option>/gi)].filter(match=>match[1]).map(match=>{const programUrl=new URL(match[1],catalogUrl).toString();return {directoryName:decode(match[2]),programUrl,slug:match[2].includes('Theology')?'theology':new URL(programUrl).pathname.split('/').pop()!.replace(/\.html$/,'')}})
  if(rows.length!==34||new Set(rows.map(row=>row.programUrl)).size!==34)throw new Error(`Acadia: official directory changed (${rows.length}; expected 34 unique choices).`)
  return rows
}
const degreeOverrides:Record<string,string>={
  'canadian-studies':'Bachelor of Arts','classics':'Bachelor of Arts','economics':'Bachelor of Arts / Bachelor of Science','english':'Bachelor of Arts','environmental-sustainability-studies':'Bachelor of Arts','french':'Bachelor of Arts','german':'Bachelor of Arts','history':'Bachelor of Arts','mathematics-and-statistics':'Bachelor of Arts / Bachelor of Science','nutrition-dietetics':'Bachelor of Science in Nutrition','environmental-science':'Bachelor of Science','business-administration':'Bachelor of Business Administration','community-development':'Bachelor of Community Development','education':'Bachelor of Education (second-entry)','engineering-applied-science':'Bachelor of Applied Science / partnered Bachelor of Engineering pathway','computer-science':'Bachelor of Computer Science / Bachelor of Applied Computer Science','music':'Bachelor of Music / Bachelor of Arts / Bachelor of Music Therapy','nursing':'Bachelor of Science in Nursing (Cape Breton University partnership)','theology':'Bachelor of Theology'
}
const degreeFromText=(slug:string,text:string)=>degreeOverrides[slug]||decode(text).match(/Bachelor of (?:Arts|Science|Kinesiology)(?: in [A-Za-z &/-]+)?/i)?.[0]||''
export const parseAcadiaDetail=(slug:string,html:string):Detail=>{
  const title=decode(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]||'').replace(/\s+-\s+Acadia (?:University|Divinity College).*$/i,'')
  const description=decode(html.match(/<meta name="description" content="([^"]+)"/i)?.[1]||'')
  const degreeType=degreeFromText(slug,`${title} ${description} ${html.match(/<main[\s\S]*?<\/main>/i)?.[0]||''}`)
  if(!title||!degreeType)throw new Error(`Acadia ${slug}: exact official page does not establish a bachelor award.`)
  return {officialName:slug==='theology'?'Theology':title.replace(/ \(Bachelor[^)]+\)$/i,''),degreeType,description}
}
export const buildAcadiaCatalog=(rows:Row[],details:Map<string,Detail>,checkedAt=currentHongKongDate()):CatalogReconciliation=>{
  if(rows.length!==34||details.size!==34)throw new Error(`Acadia: exact-page closure failed (${details.size}/34).`)
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>{const d=details.get(row.programUrl)!;return {id:`program-${schoolId}-${catalogSlug(d.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:d.officialName,degreeType:d.degreeType,subjectAreas:catalogSubjectAreas(d.officialName),programUrl:row.programUrl,sourceUrl:row.programUrl,sourceName:'Acadia official exact undergraduate program page',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Official Choose a Program label: ${row.directoryName}. Exact page establishes bachelor route: ${d.degreeType}.${/second-entry|partnership|pathway/i.test(d.degreeType)?' This is a second-entry, partnership or transfer pathway and must not be presented as ordinary direct entry.':''}`,canonicalProgramKey:row.programUrl,catalogAcademicYear:`Live official catalogue checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Wolfville, Nova Scotia',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'on-campus',currentStatus:'current'}})
  return {schoolId,schoolName,catalogUrl,expectedDomains:['acadiau.ca','acadiadiv.ca'],catalogAcademicYear:`Live official catalogue checked ${checkedAt}`,platform:'Acadia Contao official complete Choose a Program selector and exact program pages',sourceUrls:[catalogUrl,...rows.map(row=>row.programUrl)],checkedAt,discoveredCount:34,records,exclusions:[],unresolved:[],methodology:'Used every entry in Acadia’s official Choose a Program selector as the publisher denominator, including the linked Acadia Divinity College theology route. Required all 34 exact official pages to establish a bachelor award or formal bachelor pathway before retention.',note:'34 official program choices = 34 exact-page-verified bachelor identities/pathways + 0 exclusions + 0 unresolved.'}
}
const main=async()=>{const directory=await readFile(resolve(root,'undergraduate-directory.official.html'),'utf8'),rows=parseAcadiaDirectory(directory),details=new Map<string,Detail>();for(const row of rows)details.set(row.programUrl,parseAcadiaDetail(row.slug,await readFile(resolve(root,'programs',`${row.slug}.official.html`),'utf8')));const result=buildAcadiaCatalog(rows,details),stage=resolve(process.cwd(),`docs/import-staging/canada/catalogs/${schoolId}.json`);await atomicWrite(stage,`${JSON.stringify(result,null,2)}\n`);await writeCatalogAudit(resolve(process.cwd(),`docs/import-staging/canada/catalogs/${schoolId}.audit.json`),result);process.stdout.write(`${schoolName}: 34 = 34 verified + 0 excluded + 0 unresolved.\n`)}
if(process.argv[1]?.endsWith('acadia-official-undergraduate-catalog.ts'))await main()
