import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, importCatalogReconciliation, normalizeCatalogText, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { flindersUndergraduateIdentityType, reconcileFlindersCourseGroups, type FlindersCourseEvidence } from '../lib/flinders-catalog-reconciliation'

const schoolId='catalog-australia-16'
const schoolName='Flinders University'
const root=process.cwd()

const main=async()=>{
  const evidence=JSON.parse(await readFile(resolve(root,'docs/catalog-evidence/flinders/course-list-groups.json'),'utf8')) as FlindersCourseEvidence
  const {discoveredCount,groups}=reconcileFlindersCourseGroups(evidence)
  const recordsByKey=new Map<string,UndergraduateProgramIdentity>()
  const exclusions:CatalogExclusion[]=[]
  let index=0
  for(const group of groups)for(const item of group.items){
    index+=1
    const acceptedGroup=['Undergraduate','Majors','Honours','Graduate'].includes(group.heading)
    const degreeType=flindersUndergraduateIdentityType(item.title)
    if(!acceptedGroup||!degreeType){
      exclusions.push({officialName:item.title,url:item.url,reason:!acceptedGroup?`Official all-study-areas row belongs to the ${group.heading} group, outside undergraduate bachelor/major catalog scope`:`Official ${group.heading} row does not identify a bachelor award or named undergraduate major`})
      continue
    }
    const key=`${normalizeCatalogText(item.title)}::${item.url}`
    const existing=recordsByKey.get(key)
    if(existing){
      exclusions.push({officialName:item.title,url:item.url,reason:`Exact accepted ${group.heading} row repeats an identical title and URL already retained from another official group`})
      continue
    }
    recordsByKey.set(key,{
      id:`program-${schoolId}-${catalogSlug(item.title)}-${String(index).padStart(3,'0')}`,
      schoolId,officialName:item.title,degreeType,subjectAreas:catalogSubjectAreas(item.title),programUrl:item.url,sourceUrl:evidence.sourceUrl,sourceName:'Flinders official Explore Courses all-study-areas directory',checkedAt:evidence.checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,
      note:`Exact current ${degreeType==='Undergraduate major'?'undergraduate major/specialisation':'bachelor'} identity retained from the official ${group.heading} group. The official page publishes the complete all-study-areas Undergraduate, Majors, Honours, Graduate, Postgraduate and Higher degree by research groupings in one response. Fees and application fields remain separate exact-program verification work.`,
      canonicalProgramKey:degreeType==='Undergraduate major'?`${item.url}#major-${catalogSlug(item.title)}`:item.url,catalogAcademicYear:'2026 live course directory',catalogSourceUrl:evidence.sourceUrl,campus:'Campus depends on the exact course page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:/\/online\/courses\//i.test(item.url)?'online':'unknown',currentStatus:'current',
    })
  }
  const records=[...recordsByKey.values()]
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl:evidence.sourceUrl,expectedDomains:['flinders.edu.au'],catalogAcademicYear:'2026 live course directory',platform:'Flinders AEM official Explore Courses server-rendered all-study-areas directory',sourceUrls:[evidence.sourceUrl],checkedAt:evidence.checkedAt,discoveredCount,records,exclusions,unresolved:[],
    methodology:'Parsed the server-rendered All study areas course directory, required all six official category groups, reconciled every displayed row, retained named Bachelor and undergraduate-major identities from the Undergraduate, Majors, Honours and Graduate groups, preserved different named majors even when they share a parent degree URL, collapsed only identical URL/title repeats, and assigned an explicit scope reason to every other displayed row.',
    note:`Official directory groups reconcile ${discoveredCount} displayed rows into ${records.length} unique bachelor/major identities, ${exclusions.length} explicit out-of-scope or exact-repeat rows, and zero unresolved.`,
  }
  await writeCatalogAudit(resolve(root,'docs/flinders-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${discoveredCount} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved\n`)
}

await main()
