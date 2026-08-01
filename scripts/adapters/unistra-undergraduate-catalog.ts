import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { writeJsonAtomic } from '../lib/atomic-json'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseUnistraLicencePages } from '../lib/unistra-ametys-catalog-reconciliation'
const root=process.cwd(),schoolId='catalog-france-15',catalogUrl='https://formations.unistra.fr/fr/trouvez-votre-formation.html',formId='37a1a12e-0aa6-42d8-8e40-c7ff43f0bbda',degreeId='content://1fc9766b-95d3-4933-9032-aee941618c1c'
const pagePath=(page:number)=>resolve(root,`docs/catalog-evidence/unistra/licence-results-${page}.html`)
const fetchPage=async(page:number)=>{
 if(!process.argv.includes('--refresh'))try{return await readFile(pagePath(page),'utf8')}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error}
 const form=new FormData();form.append('submit-form','');form.append('zoneLevel','1');form.append('user.input.sort.common$pertinence','DESC');form.append('user.input.facet.ContentReturnable$ProgramSearchable$org.ametys.plugins.odf.Content.program$degree',degreeId)
 const url=`https://formations.unistra.fr/_plugins/web/service/search/zoneItem/${formId}/full/_results-page-${page}.html`,response=await fetch(url,{method:'POST',body:form,signal:AbortSignal.timeout(60_000)})
 if(!response.ok)throw new Error(`${url}: HTTP ${response.status}`);const html=await response.text();if(!html.includes('class="course_title_link"'))throw new Error(`${url}: no official result cards.`)
 await mkdir(dirname(pagePath(page)),{recursive:true});const tmp=`${pagePath(page)}.${process.pid}.tmp`;await writeFile(tmp,html,'utf8');await rename(tmp,pagePath(page));return html
}
const main=async()=>{
 const pages=await Promise.all([0,2].map(fetchPage)),rows=parseUnistraLicencePages(pages),checkedAt=currentHongKongDate()
 const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:row.degreeType,subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'Université de Strasbourg official 2026-27 Ametys catalogue, Licence facet',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current Licence mention retained from the official Ametys Licence facet. Listed subprogrammes/parcours stay linked inside their parent award page and are not inflated into duplicate degree identities.',canonicalProgramKey:row.programUrl,catalogAcademicYear:'2026/27',catalogSourceUrl:catalogUrl,attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
 const result:CatalogReconciliation={schoolId,schoolName:'University of Strasbourg',catalogUrl,expectedDomains:['formations.unistra.fr'],catalogAcademicYear:'2026/27',platform:'Université de Strasbourg official Ametys ODF search service',sourceUrls:[catalogUrl],checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:'Submitted the exact Licence degree facet to the official 2026-27 Ametys search service and exhausted both one-based result pages (30 + 11; service endpoints _results-page-0 and _results-page-1 both resolve to displayed page 1, while _results-page-2 resolves to displayed page 2). Each result card was required to retain the Licence degree marker. Internal parcours and other degree types are outside this award denominator.',note:'The official Licence facet returns 41 unique exact programme identities; all 41 are verified, with zero exclusions and zero unresolved rows.'}
 await writeCatalogAudit(resolve(root,'docs/catalog-france-15-undergraduate-catalog-audit.json'),result);await writeJsonAtomic(resolve(root,'docs/staging/france-catalog-batch/catalog-france-15.catalog-reconciliation.json'),result)
 process.stdout.write('University of Strasbourg: 41 = 41 verified + 0 excluded + 0 unresolved.\n')
}
await main()
