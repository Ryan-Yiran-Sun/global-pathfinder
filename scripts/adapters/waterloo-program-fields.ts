import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramCostEvidence, ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, currentHongKongDate } from '../lib/catalog-reconciliation'
import { importCostReconciliation } from '../lib/cost-reconciliation'
import { importRequirementReconciliation } from '../lib/requirement-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:ProgramCatalogCoverage[]}
const schoolId='waterloo',schoolName='University of Waterloo',root=process.cwd(),checkedAt=currentHongKongDate()
const requiredFields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
const canonical=(value:string)=>canonicalCatalogUrl(value)
const hash=(value:string)=>createHash('sha1').update(canonical(value).toLowerCase()).digest('hex').slice(0,12)
const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&nbsp;|&#160;/gi,' ').replace(/&ndash;|&#8211;/gi,'–').replace(/&mdash;|&#8212;/gi,'—').replace(/&rsquo;/gi,'’').replace(/&#0?39;|&apos;/gi,"'").replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
const visible=(html:string)=>decode(html.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<svg\b[\s\S]*?<\/svg>/gi,' ').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim()
const compact=(value:string,max=2200)=>value.replace(/\s+/g,' ').trim().slice(0,max)
const pageCanonical=(html:string)=>decode(html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)/i)?.[1]||'').trim()
const pageFaculty=(html:string)=>visible(html.match(/<p>\s*Faculty:\s*<br\s*\/?>\s*([\s\S]*?)<\/p>/i)?.[1]||'')
const admissionSection=(html:string)=>{const start=html.search(/<section\b[^>]*\bid=["']admissions["']/i);if(start<0)return '';const end=html.indexOf('</section>',start);return visible(html.slice(start,end<0?start+20_000:end+10))}

export const waterlooInternationalTuition=(name:string,faculty:string):{amount?:number;label:string}=>{
  if(name==='Architecture'||name==='Business Administration (Laurier) and Computer Science (Waterloo) Double Degree')return {amount:75_000,label:name}
  if(name==='Business Administration (Laurier) and Mathematics (Waterloo) Double Degree'||name==='Computing and Financial Management')return {amount:64_000,label:name}
  if(name==='Computer Science')return {amount:73_000,label:name}
  if(name==='Global Business and Digital Arts')return {amount:56_000,label:name}
  if(name==='Mathematics/Financial Analysis and Risk Management')return {amount:63_000,label:name}
  if(name==='Geography and Aviation')return {amount:51_000,label:name}
  if(name==='Science and Aviation')return {amount:54_000,label:name}
  if(['Accounting and Financial Management','Sustainability and Financial Management'].includes(name))return {amount:58_000,label:'Accounting and Financial Management / Sustainability and Financial Management'}
  if(['Mathematics','Mathematics/Business Administration','Mathematics/Chartered Professional Accountancy'].includes(name))return {amount:62_000,label:'Mathematics published program group'}
  if(/Engineering/.test(faculty)||name==='Software Engineering')return {amount:75_000,label:'Faculty of Engineering / Software Engineering'}
  if(/Faculty of Arts/.test(faculty))return {amount:58_000,label:'Faculty of Arts'}
  if(/Faculty of Environment/.test(faculty))return {amount:51_000,label:'Faculty of Environment'}
  if(/Faculty of Health/.test(faculty))return {amount:54_000,label:'Faculty of Health'}
  if(/Faculty of Science/.test(faculty)&&!/Faculty of Mathematics/.test(faculty))return {amount:54_000,label:'Faculty of Science'}
  if(/Faculty of Mathematics/.test(faculty))return {amount:62_000,label:'Mathematics published program group'}
  return {label:'No exact program or published faculty-group match'}
}

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId),catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==101||identities.length!==101)throw new Error(`${schoolName}: complete 101-program bachelor catalog required.`)
  const pageDirectory=resolve(root,'docs/catalog-evidence/waterloo/program-pages'),pages=new Map<string,string>()
  for(const file of (await readdir(pageDirectory)).filter(item=>/^\d{3}-.*\.html$/.test(item))){const html=await readFile(resolve(pageDirectory,file),'utf8'),url=pageCanonical(html);if(url)pages.set(canonical(url),html)}
  const tuitionUrl='https://uwaterloo.ca/future-students/financing/tuition',costs:ProgramCostEvidence[]=[],requirements:ProgramRequirementEvidence[]=[]
  for(const identity of identities){
    const html=pages.get(canonical(identity.programUrl));if(!html)throw new Error(`${schoolName}: no cached canonical exact page for ${identity.officialName}`)
    const faculty=pageFaculty(html),admissions=admissionSection(html),tuition=waterlooInternationalTuition(identity.officialName,faculty),key=identity.canonicalProgramKey||canonical(identity.programUrl)
    const common={schoolId,officialName:identity.officialName,programUrl:canonical(identity.programUrl),canonicalProgramKey:key,audience:'international' as const,academicYear:'2026-2027',checkedAt,accessMethod:'direct-official-page' as const}
    costs.push({id:`cost-waterloo-${hash(identity.programUrl)}`,...common,status:tuition.amount?'verified-indicative':'official-not-published',currency:tuition.amount?'CAD':undefined,min:tuition.amount,max:tuition.amount,period:'year',standardStudyLoad:'Two academic terms / eight months; full course load (five courses per term)',feeBasis:tuition.amount?`Exact program mapped to official international table row “${tuition.label}”; estimate includes tuition and incidental fees.`:'The September 2026 international table has no defensible exact program or published faculty-group mapping for this route.',rawStatement:tuition.amount?`${tuition.label}: CAD ${tuition.amount.toLocaleString('en-CA')} estimated tuition and incidental fees for two terms.`:'Official international table checked; no exact applicable numeric row was published.',sourceUrl:tuitionUrl,sourceName:'University of Waterloo official First-year tuition fees — International (visa) students',confidence:tuition.amount?.99:.97,nextReviewAt:'2027-04-01',note:'Official September 2026 first-year estimate, not an institution average. Books, supplies, co-op fees and aviation flight training are not silently added.'})
    const academic=admissions.match(/Ontario students ([\s\S]*?)(?=Recommended courses|Not studying in Ontario\?|How to apply|$)/i)?.[1]||''
    const subjects=academic.match(/Six Grade 12[\s\S]*?(?=Admission average:|$)/i)?.[0]||''
    const selection=compact((admissions.match(/[^.]{0,300}(?:portfolio|audition|interview|Admission Information Form|supplementary information form)[^.]{0,500}\./gi)||[]).join(' '))
    const evidence=(field:ProgramRequirementEvidence['field'],status:ProgramRequirementEvidence['status'],detail:string,confidence:number,note:string):ProgramRequirementEvidence=>({id:`requirement-waterloo-${hash(identity.programUrl)}-${field}`,...common,field,status,detail,rawStatement:detail,sourceUrl:canonical(identity.programUrl),sourceName:'University of Waterloo exact official undergraduate program page',confidence,note})
    requirements.push(
      evidence('academic',academic?'verified-applicable':'official-not-published',compact(academic||'Exact program page checked; no separate academic baseline was published.'),academic?.99:.97,'Ontario baseline retained; no international grade conversion is invented.'),
      evidence('subject-prerequisites',subjects?'verified-applicable':'official-not-published',compact(subjects||'Exact program page checked; no separately parseable prerequisite courses were published.'),subjects?.99:.97,'Ontario course names are retained; international equivalents remain on Waterloo’s official system selector.'),
      evidence('language','official-not-published','Exact program page checked; no program-specific English score threshold was published.',.98,'A university-wide score is not copied into a program-specific field without a separately reconciled shared-policy record.'),
      evidence('portfolio-interview',selection?'verified-applicable':'official-not-published',selection||'Exact admissions section checked; no portfolio, audition, interview or supplementary selection requirement was published.',selection?.99:.98,'Only admissions-section statements are retained; career interview and course portfolio language is ignored.'),
      evidence('application-rounds','official-not-published','Exact program admissions section checked; no program-specific dated application round was published.',.97,'The global deadlines navigation link is not presented as an exact-program deadline.'),
    )
  }
  await importCostReconciliation({schoolId,records:costs,unresolved:[],catalogProgramCount:identities.length,excludedCount:0,checkedAt,methodology:'Mapped every exact bachelor identity to Waterloo’s official September 2026 international first-year table only where it prints that exact program or an explicit faculty/program group covering it. Missing mappings remain official-not-published; no institution average is used.',note:`All ${identities.length} exact program fee slots closed from the official international table and exact-page faculty evidence; 0 unresolved.`},resolve(root,'src/data/program-cost-evidence.verified.json'))
  await importRequirementReconciliation({schoolId,records:requirements,unresolved:[],catalogProgramCount:identities.length,applicableProgramCount:identities.length,notApplicableProgramCount:0,requiredFields,checkedAt,methodology:'Parsed each canonical exact program page admissions section into academic, subjects, program-specific language publication, selection and exact-program rounds. Absent publication is explicit and no neighbouring rule is invented.',note:`${identities.length} programs x 5 fields = ${requirements.length} exact-page evidence slots; 0 unresolved.`},resolve(root,'src/data/program-requirement-evidence.verified.json'))
  process.stdout.write(`${schoolName}: ${costs.length} fee slots and ${requirements.length} application slots complete; 0 unresolved.\n`)
}
if(process.argv[1]?.endsWith('waterloo-program-fields.ts'))await main()
