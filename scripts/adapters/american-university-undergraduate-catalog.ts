import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-united-states-37', schoolName='American University', catalogUrl='https://catalog.american.edu/content.php?catoid=23&navoid=4419', checkedAt=currentHongKongDate()
const main=async()=>{
 const school=allSchools.find(record=>record.id===schoolId); if(!school||school.name!==schoolName)throw new Error('American University identity mismatch.')
 const markdown=await readFile(resolve(process.cwd(),'docs/catalog-evidence/american-university/2026-27-major-programs.md'),'utf8')
 const rows=[...markdown.matchAll(/\[([^\]]+)\]\(https?:\/\/catalog\.american\.edu\/preview_program\.php\?catoid=23&poid=(\d+)(?:&returnto=\d+)?\)/g)].map(m=>({name:m[1],poid:Number(m[2])}))
 if(rows.length!==78||new Set(rows.map(r=>r.poid)).size!==78)throw new Error(`American University denominator drift: ${rows.length}.`)
 const accepted=rows.filter(r=>/\((?:BA|BS|BFA|BSBA)\)$/.test(r.name)); const exclusions=rows.filter(r=>!accepted.includes(r)).map(r=>({officialName:r.name,url:`https://catalog.american.edu/preview_program.php?catoid=23&poid=${r.poid}&returnto=4419`,reason:'Official Major Program row is explicitly not an awarded bachelor degree (second-major-only pathway)'}))
 const records=accepted.map((r,i):UndergraduateProgramIdentity=>{const award=r.name.match(/\(([^()]*)\)$/)?.[1]||'bachelor'; const url=canonicalCatalogUrl(`https://catalog.american.edu/preview_program.php?catoid=23&poid=${r.poid}&returnto=4419`); return {id:`program-${schoolId}-${catalogSlug(r.name)}-${String(i+1).padStart(3,'0')}`,schoolId,officialName:r.name,degreeType:`Bachelor degree (${award})`,subjectAreas:catalogSubjectAreas(r.name),programUrl:url,sourceUrl:catalogUrl,sourceName:`${schoolName} official 2026–27 Major Program directory`,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact bachelor identity from the complete official current Major Program (UG) directory.',canonicalProgramKey:url,catalogAcademicYear:'2026–27',catalogSourceUrl:catalogUrl,campus:school.city,teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'}})
 const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['catalog.american.edu'],catalogAcademicYear:'2026–27',platform:'American University official Acalog Major Program (UG) directory',sourceUrls:[catalogUrl],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Reconciled all unique poid rows in the official 2026–27 Major Program (UG) directory. BA, BS, BFA and BSBA awards are retained; the explicitly second-major-only row is excluded.',note:`${rows.length} official rows = ${records.length} verified bachelor identities + ${exclusions.length} exclusion + 0 unresolved.`}
 await writeCatalogAudit(resolve(process.cwd(),'docs/american-university-undergraduate-catalog-audit.json'),result); if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result); process.stdout.write(`${schoolName} catalog complete: ${records.length} verified + ${exclusions.length} excluded + 0 unresolved = ${rows.length} official rows.\n`)
}
await main()
