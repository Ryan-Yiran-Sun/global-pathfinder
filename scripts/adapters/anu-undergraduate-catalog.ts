import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, writeCatalogAudit, type CatalogReconciliation } from '../lib/catalog-reconciliation'

type AnuProgram={AcademicPlanCode:string;ProgramName:string;ProgramAcademicYear:string;Duration:number;ModeOfDelivery:string;AcademicCareer:string}
type SearchResponse={TotalCount:number;Items:AnuProgram[]}
const schoolId='catalog-australia-0';const schoolName='Australian National University';const academicYear='2026';const checkedAt=currentHongKongDate()
const catalogUrl='https://programsandcourses.anu.edu.au/Catalogue';const endpoint='https://programsandcourses.anu.edu.au/data/ProgramSearch/GetProgramsUnderGraduate'
const fetchText=async(url:string)=>{const response=await fetch(url,{headers:{'User-Agent':'GlobalPathFinderEvidenceMaintainer/1.0 (+educational data maintenance)'},signal:AbortSignal.timeout(45_000)});if(!response.ok)throw new Error(`${url}: HTTP ${response.status}`);return response.text()}
const normalizeText=(value:string)=>value.replace(/&nbsp;|&#160;/g,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
const detailValue=(html:string,pattern:RegExp)=>normalizeText(html.match(pattern)?.[1]||'')

const main=async()=>{
  const query=new URLSearchParams({AcademicYear:academicYear,PageIndex:'0',PageSize:'500',MaxPageSize:'500',ShowAll:'true',SearchText:''})
  const response=JSON.parse(await fetchText(`${endpoint}?${query}`)) as SearchResponse
  if(response.Items.length!==response.TotalCount)throw new Error(`ANU API returned ${response.Items.length}/${response.TotalCount} undergraduate rows.`)
  const unique=[...new Map(response.Items.map(item=>[item.AcademicPlanCode,item])).values()]
  if(unique.length!==response.TotalCount)throw new Error(`ANU undergraduate API contains duplicate program codes (${unique.length}/${response.TotalCount}).`)
  const evidenceDirectory=resolve(process.cwd(),'docs/catalog-evidence/anu');await mkdir(evidenceDirectory,{recursive:true})
  await writeFile(resolve(evidenceDirectory,'2026-undergraduate-programs.json'),`${JSON.stringify({schoolId,schoolName,catalogUrl,endpoint,catalogAcademicYear:academicYear,discoveredCount:unique.length,rows:unique},null,2)}\n`,'utf8')
  const records:UndergraduateProgramIdentity[]=unique.map((item,index)=>{const url=`https://programsandcourses.anu.edu.au/${academicYear}/program/${item.AcademicPlanCode}`;return {id:`program-${schoolId}-${catalogSlug(item.ProgramName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:item.ProgramName,degreeType:/Bachelor/i.test(item.ProgramName)?item.ProgramName.match(/Bachelor[^,(]*/i)?.[0]||'Bachelor degree':'Undergraduate degree pathway',subjectAreas:catalogSubjectAreas(item.ProgramName),programUrl:url,sourceUrl:endpoint,sourceName:'ANU official undergraduate program catalogue API',checkedAt,status:'verified-identity',discoveryMethod:'official-api',confidence:.99,note:'Exact current undergraduate program identity returned by the ANU public catalogue endpoint. All endpoint rows are reconciled in the audit.',canonicalProgramKey:url,catalogAcademicYear:academicYear,catalogSourceUrl:catalogUrl,campus:'Canberra',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:item.ModeOfDelivery==='In Person'?'on-campus':item.ModeOfDelivery==='Online'?'online':'unknown',currentStatus:'current'}})
  const reconciliation:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['programsandcourses.anu.edu.au'],catalogAcademicYear:academicYear,platform:'ANU official catalogue API',sourceUrls:[catalogUrl,endpoint],checkedAt,discoveredCount:unique.length,records,exclusions:[],unresolved:[],methodology:'Queried the public ANU catalogue endpoint with the Undergraduate career scope and ShowAll=true; deduplicated stable academic plan codes and retained every returned program identity.',note:`All ${unique.length} undergraduate endpoint rows were retained as exact official program identities.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/anu-undergraduate-catalog-audit.json'),reconciliation)
  await importCatalogReconciliation(reconciliation)

  const existingCostPath=resolve(process.cwd(),'src/data/program-cost-evidence.verified.json')
  const costs:ProgramCostEvidence[]=[];const unresolved:Array<{schoolId:string;programUrl:string;reason:string;checkedAt:string}>=[]
  for(const [index,item] of unique.entries()){
    const programUrl=`https://programsandcourses.anu.edu.au/${academicYear}/program/${item.AcademicPlanCode}`
    try{
      const html=await fetchText(programUrl)
      await writeFile(resolve(evidenceDirectory,`${item.AcademicPlanCode.toLowerCase()}.html`),html,'utf8')
      const raw=detailValue(html,/Annual indicative fee for international students<\/dt>\s*<dd>([\s\S]*?)<\/dd>/i)
      const amount=Number(raw.replace(/[^0-9.]/g,''))
      if(amount)costs.push({id:`cost-anu-${item.AcademicPlanCode.toLowerCase()}`,schoolId,officialName:item.ProgramName,programUrl,canonicalProgramKey:programUrl,audience:'international',status:'verified-indicative',currency:'AUD',min:amount,max:amount,academicYear,period:'year',standardStudyLoad:'48 units per year unless the program duration is less than 48 units',feeBasis:'ANU annual indicative international fee; payable tuition varies by courses selected and is reviewed annually.',rawStatement:`Annual indicative fee for international students ${raw}`,sourceUrl:programUrl,sourceName:'ANU official program Admission & Fees page',checkedAt,accessMethod:'direct-official-page',confidence:.99,nextReviewAt:'2026-10-01',note:'Official program-page indicative fee for the displayed academic year. It is not a payment quote and may vary with course selection.'})
      else if(/not available to International students in Australia on a student visa/i.test(html))costs.push({id:`cost-anu-${item.AcademicPlanCode.toLowerCase()}`,schoolId,officialName:item.ProgramName,programUrl,canonicalProgramKey:programUrl,audience:'international',status:'not-applicable',academicYear,period:'variable',feeBasis:'The exact official program page states that this concurrent diploma is not available to international students in Australia on a student visa.',rawStatement:'This program is not available to International students in Australia on a student visa (sub class 500).',sourceUrl:programUrl,sourceName:'ANU official program Admission Requirements page',checkedAt,accessMethod:'direct-official-page',confidence:.99,nextReviewAt:'2026-10-01',note:'No international tuition amount is asserted because the official page marks the pathway unavailable to the target international student-visa audience.'})
      else if(/Diploma of Studies is an exit award only/i.test(html))costs.push({id:`cost-anu-${item.AcademicPlanCode.toLowerCase()}`,schoolId,officialName:item.ProgramName,programUrl,canonicalProgramKey:programUrl,audience:'international',status:'not-applicable',academicYear,period:'variable',feeBasis:'The exact official program page identifies this as an exit award only, not a separately commenced undergraduate program.',rawStatement:'The Diploma of Studies is an exit award only.',sourceUrl:programUrl,sourceName:'ANU official program Admission Requirements page',checkedAt,accessMethod:'direct-official-page',confidence:.99,nextReviewAt:'2026-10-01',note:'A standalone annual international tuition amount is not applicable to an exit-only award.'})
      else throw new Error('International annual indicative fee or explicit non-applicable rule not found.')
    }catch(error){unresolved.push({schoolId,programUrl,reason:error instanceof Error?error.message:String(error),checkedAt})}
    const completed=index+1;if(completed%10===0)process.stdout.write(`ANU fees ${completed}/${unique.length}\n`)
  }
  await importCostReconciliation({schoolId,records:costs,unresolved,catalogProgramCount:unique.length,checkedAt,methodology:'Fetched every exact ANU undergraduate program page and parsed the International annual indicative fee. No institution average is substituted.',note:unresolved.length?`${unresolved.length} exact program pages remain unresolved.`:`All ${unique.length} exact undergraduate programs have official 2026 indicative international fee evidence.`,excludedCount:0},existingCostPath)
  process.stdout.write(`ANU catalog complete: ${records.length}; fees ${costs.length}/${records.length}; unresolved ${unresolved.length}.\n`)
}

await main()
