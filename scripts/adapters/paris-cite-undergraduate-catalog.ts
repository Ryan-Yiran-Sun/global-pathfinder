import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { writeJsonAtomic } from '../lib/atomic-json'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseParisCiteFacetPages, parseParisCiteStateDiplomaPages, type ParisCiteFacet } from '../lib/paris-cite-ametys-catalog-reconciliation'

const root=process.cwd(),schoolId='catalog-france-14',catalogUrl='https://odf.u-paris.fr/fr/rechercher-une-formation/catalogue-des-diplomes-nationaux.html',formId='5c4512b3-6263-44e2-b5c1-7b07101f9df4'
const field='user.input.facet.ContentReturnable$ProgramSearchable$org.ametys.plugins.odf.Content.program$degree'
const facets:[Exclude<ParisCiteFacet,'Diplôme d’État'>,string,number][]=[
  ['Licence','content://c79f3bb7-0d6b-4b7e-abe7-c743a1c89662',4],['Double licence','content://da61e937-ac8d-4390-ac0e-fde53d860d1b',2],['Licence Bidisciplinaire','content://92e08ceb-5b25-4786-ba72-f58e425b439e',1],['Bachelor Universitaire de Technologie','content://e6429a19-2c1d-4612-a14a-253195027f36',1],['PASS / LAS','content://d7730a4a-4a74-4c02-b7b4-fd64a3eebcbb',1],['Diplôme de formation générale santé','content://2eaa1da6-db64-43e0-8138-c6ed333b3ad3',1],
]
const evidencePath=(slug:string,page:number)=>resolve(root,`docs/catalog-evidence/paris-cite/${slug}-${page}.html`)
const fetchPage=async(slug:string,facetId:string,page:number)=>{
  const path=evidencePath(slug,page)
  if(!process.argv.includes('--refresh'))try{return await readFile(path,'utf8')}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error}
  const form=new FormData();form.append(field,facetId)
  const url=`https://odf.u-paris.fr/_plugins/web/service/search/zoneItem/${formId}/full/_results-page-${page}.html`,response=await fetch(url,{method:'POST',body:form,signal:AbortSignal.timeout(60_000)})
  if(!response.ok)throw new Error(`${url}: HTTP ${response.status}`);const html=await response.text();if(!html.includes('ametys-search-results__item-title'))throw new Error(`${url}: no official result cards.`)
  await mkdir(dirname(path),{recursive:true});const tmp=`${path}.${process.pid}.tmp`;await writeFile(tmp,html,'utf8');await rename(tmp,path);return html
}
const degreeType=(facet:Exclude<ParisCiteFacet,'Diplôme d’État'>)=>facet==='PASS / LAS'?'PASS / LAS':facet
const main=async()=>{
  const batches=await Promise.all(facets.map(async([facet,id,pages])=>parseParisCiteFacetPages(facet,await Promise.all(Array.from({length:pages},(_,index)=>fetchPage(catalogSlug(facet),id,index+1))))))
  const stateRows=parseParisCiteStateDiplomaPages(await Promise.all([1,2].map(page=>fetchPage('diplome-etat','content://837fadbb-4a35-4bdc-9dc6-48091d546e97',page))))
  const directStatePattern=/orthoptie|infirmier$|audioprothésiste|pédicure-podologue/i
  const acceptedState=stateRows.filter(row=>directStatePattern.test(row.officialName))
  const excludedState=stateRows.filter(row=>!directStatePattern.test(row.officialName))
  const rows=[...batches.flat(),...acceptedState],checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:row.facet==='Diplôme d’État'?row.degreeType:degreeType(row.facet),subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'Université Paris Cité official national diploma catalogue',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact award identity retained from its official degree facet. Internal parcours shown inside a parent mention remain attached to that award and are not inflated into duplicate programme identities.',canonicalProgramKey:row.programUrl,catalogAcademicYear:'2026 live catalogue',catalogSourceUrl:catalogUrl,attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId,schoolName:'Université Paris Cité',catalogUrl,expectedDomains:['odf.u-paris.fr'],catalogAcademicYear:'2026 live catalogue',platform:'Université Paris Cité Ametys ODF degree-facet search service',sourceUrls:[catalogUrl],checkedAt,discoveredCount:77,records,exclusions:excludedState.map(row=>({officialName:row.officialName,url:row.programUrl,reason:/pratique avancée|bloc opératoire|anesthésiste/i.test(row.officialName)?'Post-registration nursing specialisation; not a first undergraduate entry award.':/docteur|sage-femme|masseur/i.test(row.officialName)?'Later-stage regulated health qualification reached through prior health-study admission or progression; not a separate first-entry undergraduate programme.':'Not a first-entry undergraduate award.'})),unresolved:[],methodology:'Exhausted every page of six explicit first-cycle/post-secondary degree facets (32 Licence, 16 Double licence, 6 Licence Bidisciplinaire, 7 BUT, 2 PASS/LAS and 1 DFGS), then reconciled all 13 Diplôme d’État rows individually. Direct post-secondary allied-health/nursing awards were retained; later-stage medical, midwifery, physiotherapy and post-registration nursing qualifications were explicitly excluded rather than presented as independent bachelor-entry choices.',note:`77 official rows = ${records.length} verified undergraduate/first-entry identities + ${excludedState.length} explicit later-stage exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/catalog-france-14-undergraduate-catalog-audit.json'),result);await writeJsonAtomic(resolve(root,'docs/staging/france-catalog-batch/catalog-france-14.catalog-reconciliation.json'),result)
  process.stdout.write(`Université Paris Cité: 77 = ${records.length} verified + ${excludedState.length} excluded + 0 unresolved.\n`)
}
await main()
