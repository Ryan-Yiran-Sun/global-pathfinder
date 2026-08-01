import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

type AuditRecord={officialName:string;programUrl:string;officialPageTitle?:string;selectionTermsDetected:boolean;selectionSnippets:string[];feeTermsDetected:boolean;feeSnippets:string[];status:string}
type Audit={schoolId:string;schoolName:string;checkedAt:string;academicYear:string;expectedProgramCount:number;uniqueProgramUrlCount:number;records:AuditRecord[]}
type Configuration={key:string;auditPath:string;queuePath:string}

const configurations:Configuration[]=[
  {key:'colorado',auditPath:'docs/requirement-evidence/colorado-boulder/2026-27-exact-program-page-audit.json',queuePath:'docs/field-exception-queues/colorado-boulder.json'},
  {key:'miami',auditPath:'docs/requirement-evidence/miami/2026-27-exact-program-page-audit.json',queuePath:'docs/field-exception-queues/miami.json'},
  {key:'rice',auditPath:'docs/requirement-evidence/rice/2025-26-exact-program-page-audit.json',queuePath:'docs/field-exception-queues/rice.json'},
  {key:'ut-austin',auditPath:'docs/requirement-evidence/ut-austin/2025-26-exact-program-page-audit.json',queuePath:'docs/field-exception-queues/ut-austin.json'},
]
const root=process.cwd()
const unique=(values:string[])=>[...new Set(values.map(value=>value.replace(/\s+/g,' ').trim()).filter(Boolean))]
const laterStage=/\b(?:current|enrolled|matriculat\w*|freshman or sophomore|sophomore|junior|senior|fourth year|after completing|after completion|graduate portion|ms[- ]phase|internal transfer|change of major)\b/i
const directEntry=/\b(?:undergraduate applicant|first[- ]year applicant|incoming first[- ]year|applicants? (?:must|required|submit)|admission (?:to|into) (?:the )?(?:bfa|bmus|barch|bachelor|undergraduate)|audition.{0,80}(?:undergraduate|applicant)|portfolio.{0,80}(?:applicant|admission))\b/i
const selectionSpecific=/\b(?:audition|portfolio|interview|supplemental application|separate application|tryout)\b/i
const feeSpecific=/\b(?:additional fee|additional fees|program fee|course fee|differential tuition|tuition differential|surcharge|private lessons?|studio fee|lab(?:oratory)? fee)\b/i

const main=async()=>{
  for(const configuration of configurations){
    const audit=JSON.parse(await readFile(resolve(root,configuration.auditPath),'utf8')) as Audit
    const rows=audit.records.map(record=>{
      const selection=unique(record.selectionSnippets||[])
      const fees=unique(record.feeSnippets||[])
      const direct=selection.filter(snippet=>directEntry.test(snippet)&&selectionSpecific.test(snippet)&&!laterStage.test(snippet))
      const internal=selection.filter(snippet=>laterStage.test(snippet)&&selectionSpecific.test(snippet))
      const ambiguous=selection.filter(snippet=>selectionSpecific.test(snippet)&&!direct.includes(snippet)&&!internal.includes(snippet))
      const feeExceptions=fees.filter(snippet=>feeSpecific.test(snippet))
      return {officialName:record.officialName,officialPageTitle:record.officialPageTitle,programUrl:record.programUrl,directEntryCandidates:direct,internalOrLaterStageCandidates:internal,ambiguousSelectionCandidates:ambiguous,feeExceptionCandidates:feeExceptions}
    }).filter(row=>row.directEntryCandidates.length||row.internalOrLaterStageCandidates.length||row.ambiguousSelectionCandidates.length||row.feeExceptionCandidates.length)
    const summary={
      identities:audit.expectedProgramCount,uniqueProgramUrls:audit.uniqueProgramUrlCount,
      directEntryPrograms:rows.filter(row=>row.directEntryCandidates.length).length,
      internalOrLaterStagePrograms:rows.filter(row=>row.internalOrLaterStageCandidates.length).length,
      ambiguousSelectionPrograms:rows.filter(row=>row.ambiguousSelectionCandidates.length).length,
      feeExceptionPrograms:rows.filter(row=>row.feeExceptionCandidates.length).length,
    }
    const output={schoolId:audit.schoolId,schoolName:audit.schoolName,checkedAt:audit.checkedAt,academicYear:audit.academicYear,methodology:'Derived only from cached official project-page body text. Rules triage snippets for review; they do not convert keyword hits into verified admission or fee facts. Direct-entry and fee candidates require official-context interpretation before import.',summary,records:rows}
    const path=resolve(root,configuration.queuePath);await mkdir(dirname(path),{recursive:true});await writeFile(path,`${JSON.stringify(output,null,2)}\n`,'utf8')
    process.stdout.write(`${audit.schoolName}: ${JSON.stringify(summary)}\n`)
  }
}

await main()
