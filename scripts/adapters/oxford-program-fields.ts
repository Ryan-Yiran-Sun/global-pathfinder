import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramRequirementEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importRequirementReconciliation, type RequirementReconciliation } from '../lib/requirement-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[]}
const root=process.cwd(),schoolId='oxford',checkedAt=currentHongKongDate(),summaryUrl='https://www.ox.ac.uk/admissions/undergraduate/courses/admissions-requirements/summary-table-of-admissions-requirements',timelineUrl='https://www.ox.ac.uk/admissions/undergraduate/applying-to-oxford/admissions-timeline'
const clean=(value:string)=>value.replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)
const main=async()=>{
 const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot,identities=snapshot.records.filter(record=>record.schoolId===schoolId)
 if(identities.length!==51)throw new Error(`Oxford expected 51 exact undergraduate identities, found ${identities.length}.`)
 const html=await readFile(resolve(root,'docs/requirement-evidence/oxford/requirements-summary.rendered.official.html'),'utf8'),timeline=clean(await readFile(resolve(root,'docs/requirement-evidence/oxford/2027-admissions-timeline.rendered.official.html'),'utf8'))
 if(!/15 October/.test(timeline)||!/10 November/.test(timeline)||!/early to mid-December/.test(timeline))throw new Error('Oxford 2027 official timeline evidence changed or is incomplete.')
 const table=new Map([...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].slice(1).map(match=>{const cells=[...match[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(cell=>clean(cell[1]));return [cells[0],cells]}))
 const missing=identities.filter(identity=>!table.has(identity.officialName));if(missing.length)throw new Error(`Oxford requirements table missing: ${missing.map(item=>item.officialName).join(', ')}`)
 const records:ProgramRequirementEvidence[]=[],fields:ProgramRequirementEvidence['field'][]=['academic','subject-prerequisites','language','portfolio-interview','application-rounds']
 for(const identity of identities){const cells=table.get(identity.officialName) as string[],academic=cells[1],subjects=cells[2],test=cells[3],written=cells[4],common={schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,audience:'international' as const,academicYear:'2027 entry',checkedAt,accessMethod:'direct-official-page' as const};const evidence=(field:ProgramRequirementEvidence['field'],status:ProgramRequirementEvidence['status'],detail:string,sourceUrl=summaryUrl,note=''):ProgramRequirementEvidence=>({id:`requirement-oxford-${hash(identity.programUrl)}-${field}`,...common,field,status,detail,rawStatement:detail,sourceUrl,sourceName:sourceUrl===timelineUrl?'University of Oxford official 2027 admissions timeline':'University of Oxford official admissions requirements summary table',confidence:.995,note})
  records.push(
   evidence('academic','verified-applicable',`Published A-level or equivalent entrance qualification: ${academic}. Oxford directs applicants with other accepted international qualifications to its official equivalency guidance; no country-specific conversion is inferred here.`),
   evidence('subject-prerequisites',subjects&&subjects!=='None'?'verified-applicable':'official-not-published',subjects&&subjects!=='None'?`Published subject choices: ${subjects}.`:'The official course row publishes no required, recommended or relevant school subject choice.'),
   evidence('language','official-not-published','The course requirements summary does not publish an English-test threshold attributable to this exact course. Teaching in English is not treated as an admissions score requirement.'),
   evidence('portfolio-interview','verified-applicable',`Admissions test: ${test||'None published'}. Written work: ${written||'None published'}. Oxford’s official 2027 timeline states that shortlisted applicants are interviewed in early to mid-December; this is a conditional shortlisted-applicant stage, not a claim that every applicant is interviewed.`,test&&test!=='None'?summaryUrl:timelineUrl,'Tests and written work are exact-course fields; interviews are explicitly conditional on shortlisting.'),
   evidence('application-rounds','verified-applicable','For 2027 entry, applications may be submitted from early September and the final UCAS deadline is 6pm UK time on 15 October 2026. Required written work is due by 10 November; shortlisting begins from late November, interviews run in early to mid-December, and decisions are released on 12 January 2027.',timelineUrl,'Dates are retained exactly for 2027 entry and are not rolled forward.'),
  )}
 const result:RequirementReconciliation={schoolId,records,unresolved:[],catalogProgramCount:51,applicableProgramCount:51,notApplicableProgramCount:0,requiredFields:fields,checkedAt,methodology:'Joined all 51 exact Oxford undergraduate identities to the official 52-row admissions-requirements table by exact course name, excluding the graduate-entry Medicine row already excluded from the catalog. Stored academic threshold, subject choices, test/written-work and the official 2027 admissions timeline separately. A missing English-test threshold remains official-not-published; teaching language is not substituted.',note:'51 programmes x 5 fields = 255 field-level evidence states; 0 unresolved. The additional table row Law with Law Studies in Europe is treated as a route within Law rather than inflated into a separate A-Z course identity.'}
 await importRequirementReconciliation(result,resolve(root,'src/data/program-requirement-evidence.verified.json'));process.stdout.write('University of Oxford: 255/255 exact application field states imported; 0 unresolved.\n')
}
await main()
