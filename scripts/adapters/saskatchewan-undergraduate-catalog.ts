import { resolve,relative } from 'node:path'
import { writeFile } from 'node:fs/promises'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, normalizeCatalogText, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { canonicalSaskatchewanUrl, classifySaskatchewanProgram, parseSaskatchewanProgramPage, parseSaskatchewanUndergraduateDirectory, type SaskatchewanDirectoryRow, type SaskatchewanProgramPage } from '../lib/saskatchewan-catalog-reconciliation'

const schoolId='catalog-canada-10'
const schoolName='University of Saskatchewan'
const catalogUrl='https://programs.usask.ca/programs/list-of-programs.php'
const checkedAt=currentHongKongDate()
const root=process.cwd()
const evidenceRoot=resolve(root,'docs/catalog-evidence/saskatchewan')
const forestReplacement='https://admissions.usask.ca/forest-resources.php'

const mapLimit=async<T,R>(items:T[],limit:number,work:(item:T,index:number)=>Promise<R>)=>{
  const results=new Array<R>(items.length)
  let cursor=0
  const worker=async()=>{while(cursor<items.length){const index=cursor++;results[index]=await work(items[index],index)}}
  await Promise.all(Array.from({length:Math.min(limit,Math.max(1,items.length))},worker))
  return results
}

const evidenceUrl=(row:SaskatchewanDirectoryRow)=>/Forest Resources Certificate/i.test(row.officialName)?forestReplacement:row.programUrl

const fetchPages=async(rows:SaskatchewanDirectoryRow[],refresh:boolean)=>{
  const unique=[...new Map(rows.map(row=>[canonicalSaskatchewanUrl(evidenceUrl(row)),row])).values()]
  const failures:Array<{officialName:string;url:string;reason:string}>=[]
  const pages=new Map<string,SaskatchewanProgramPage>()
  await mapLimit(unique,10,async(row,index)=>{
    const url=evidenceUrl(row)
    try{
      const html=await readOfficialOrEvidence(url,resolve(evidenceRoot,'entry-pages',`${String(index+1).padStart(3,'0')}-${catalogSlug(row.officialName)}.html`),refresh,{minLength:20_000,timeoutMs:90_000})
      pages.set(canonicalSaskatchewanUrl(url),parseSaskatchewanProgramPage(html,url))
    }catch(error){failures.push({officialName:row.officialName,url,reason:String(error)})}
  })
  if(failures.length)throw new Error(`Saskatchewan: ${failures.length} entry page(s) failed after caching all successes: ${failures.map(item=>`${item.officialName} (${item.url}): ${item.reason}`).join('; ')}`)
  return pages
}

const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  const directoryHtml=await readOfficialOrEvidence(catalogUrl,resolve(evidenceRoot,'list-of-programs.html'),refresh,{minLength:80_000,timeoutMs:90_000})
  const rows=parseSaskatchewanUndergraduateDirectory(directoryHtml,catalogUrl)
  const uniqueEntryRows=[...new Map(rows.map(row=>[canonicalSaskatchewanUrl(evidenceUrl(row)),row])).values()],entryEvidenceByUrl=new Map(uniqueEntryRows.map((row,index)=>[canonicalSaskatchewanUrl(evidenceUrl(row)),resolve(evidenceRoot,'entry-pages',`${String(index+1).padStart(3,'0')}-${catalogSlug(row.officialName)}.html`)]))
  const entryPages=await fetchPages(rows,refresh)
  const aggregateRows=rows.filter(row=>entryPages.get(canonicalSaskatchewanUrl(evidenceUrl(row)))?.childPrograms.length)
  const childNodes=aggregateRows.flatMap(row=>{
    const page=entryPages.get(canonicalSaskatchewanUrl(evidenceUrl(row)))!
    const primaryUrls=new Set(page.primaryChildPrograms.map(child=>canonicalSaskatchewanUrl(child.programUrl)))
    return page.childPrograms.map((child,index)=>({...child,parentName:row.officialName,parentIndex:row.directoryIndex,childIndex:index+1,isProgramOption:!primaryUrls.has(canonicalSaskatchewanUrl(child.programUrl))}))
  })
  const uniqueChildren=[...new Map(childNodes.map(node=>[canonicalSaskatchewanUrl(node.programUrl),node])).values()]
  const legacyChildren=[...new Map(rows.flatMap(row=>entryPages.get(canonicalSaskatchewanUrl(evidenceUrl(row)))!.primaryChildPrograms).map(node=>[canonicalSaskatchewanUrl(node.programUrl),node])).values()]
  const legacyEvidenceByUrl=new Map(legacyChildren.map((node,index)=>[canonicalSaskatchewanUrl(node.programUrl),resolve(evidenceRoot,'leaf-pages',`${String(index+1).padStart(3,'0')}-${catalogSlug(node.officialName)}.html`)]))
  const childPages=new Map<string,SaskatchewanProgramPage>()
  const childEvidenceByUrl=new Map<string,string>()
  const failures:Array<{officialName:string;url:string;reason:string}>=[]
  await mapLimit(uniqueChildren,10,async(node)=>{
    try{
      const evidencePath=legacyEvidenceByUrl.get(canonicalSaskatchewanUrl(node.programUrl))||resolve(evidenceRoot,'leaf-pages',`option-${String(node.parentIndex).padStart(3,'0')}-${String(node.childIndex).padStart(2,'0')}-${catalogSlug(node.officialName)}.html`)
      const html=await readOfficialOrEvidence(node.programUrl,evidencePath,refresh,{minLength:20_000,timeoutMs:90_000})
      childPages.set(canonicalSaskatchewanUrl(node.programUrl),parseSaskatchewanProgramPage(html,node.programUrl))
      childEvidenceByUrl.set(canonicalSaskatchewanUrl(node.programUrl),evidencePath)
    }catch(error){failures.push({officialName:node.officialName,url:node.programUrl,reason:String(error)})}
  })
  if(failures.length)throw new Error(`Saskatchewan: ${failures.length} leaf page(s) failed after caching all successes: ${failures.map(item=>`${item.officialName} (${item.url}): ${item.reason}`).join('; ')}`)

  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  const acceptedUrls=new Set<string>()
  const exactPageManifest:Array<{programUrl:string;evidencePath:string}>=[]
  const seenEntryUrls=new Set<string>()
  const addClassification=(label:string,url:string,page:SaskatchewanProgramPage,nodeIndex:number,context:string,evidencePath:string)=>{
    const canonical=canonicalSaskatchewanUrl(url)
    const classification=classifySaskatchewanProgram(label,page)
    if(classification.kind==='exclude'){exclusions.push({officialName:label,url,reason:classification.reason});return}
    if(acceptedUrls.has(canonical)){exclusions.push({officialName:label,url,reason:'Official catalogue node resolves to an exact bachelor page already retained elsewhere in the same complete directory; excluded as a duplicate route, not a second program identity.'});return}
    acceptedUrls.add(canonical)
    exactPageManifest.push({programUrl:url,evidencePath:relative(root,evidencePath)})
    records.push({id:`program-${schoolId}-${catalogSlug(classification.officialName)}-${String(nodeIndex).padStart(3,'0')}`,schoolId,officialName:classification.officialName,degreeType:classification.degreeType,subjectAreas:catalogSubjectAreas(`${classification.officialName} ${classification.degreeType}`),programUrl:url,sourceUrl:catalogUrl,sourceName:'University of Saskatchewan official 2026-27 Course and Program Catalogue complete Undergraduate directory plus exact program pages',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact current bachelor identity retained from ${context}. Credential evidence: ${classification.degreeType}. Aggregate subjects, minors, certificates, recognitions, options, post-degree routes and professional doctorates are separately accounted for and are not promoted to bachelor identities. Fees and application fields remain separate field-evidence work.`,canonicalProgramKey:canonical,catalogAcademicYear:'2026-27 University Catalogue (May 1, 2026-April 30, 2027)',catalogSourceUrl:catalogUrl,campus:'Saskatoon, Saskatchewan',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'on-campus',currentStatus:'current'})
  }

  for(const row of rows){
    const url=evidenceUrl(row)
    const canonical=canonicalSaskatchewanUrl(url)
    if(seenEntryUrls.has(canonical)){exclusions.push({officialName:row.officialName,url,reason:'Duplicate official Undergraduate directory alias points to an entry already accounted for.'});continue}
    seenEntryUrls.add(canonical)
    const page=entryPages.get(canonical)!
    if(page.childPrograms.length){exclusions.push({officialName:row.officialName,url:row.programUrl,reason:`Official Undergraduate row is an aggregate subject page expanded into ${page.childPrograms.length} exact child program nodes; the container is not itself a separate bachelor identity.`});continue}
    addClassification(row.officialName,url,page,row.directoryIndex,'a direct row in the complete 190-row Undergraduate directory and its exact current page',entryEvidenceByUrl.get(canonical)!)
  }
  for(const [index,node] of childNodes.entries()){
    const page=childPages.get(canonicalSaskatchewanUrl(node.programUrl))!
    if(node.isProgramOption){exclusions.push({officialName:node.officialName,url:node.programUrl,reason:`Official ${node.parentName} page places this route under Program Options after the complete primary Programs list; it is an option within the bachelor degree, not a separate application identity.`});continue}
    addClassification(node.officialName,node.programUrl,page,rows.length+index+1,`the ${node.parentName} aggregate page's complete official Programs list and the exact child page`,childEvidenceByUrl.get(canonicalSaskatchewanUrl(node.programUrl))!)
  }

  const discoveredCount=rows.length+childNodes.length
  const sourceUrls=[catalogUrl,...new Set([...rows.map(evidenceUrl),...childNodes.map(node=>node.programUrl)])]
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['programs.usask.ca','admissions.usask.ca'],catalogAcademicYear:'2026-27 University Catalogue (May 1, 2026-April 30, 2027)',platform:'USask Cascade complete Undergraduate directory with recursive exact Programs expansion',sourceUrls,checkedAt,discoveredCount,records,exclusions,unresolved:[],methodology:'Used every one of the 190 official Undergraduate directory rows as the top-level denominator, fetched each of the 189 unique current entry pages, recursively expanded every exact Programs section, fetched every unique child page, and accounted for both the 190 directory nodes and every child node. Aggregate containers and duplicate aliases are explicit exclusions; bachelor retention requires exact-page credential evidence. Non-bachelor certificates/minors/diplomas/recognitions, options, post-degree routes and professional doctorates are explicit exclusions. The obsolete Forest Resources Cascade link was resolved through the current official USask Admissions page and its current official catalogue link.',note:`${discoveredCount} official catalogue nodes = ${records.length} verified bachelor identities + ${exclusions.length} explicit exclusions + 0 unresolved. Top level: ${rows.length} rows / ${seenEntryUrls.size} unique maintained entries; recursive expansion: ${aggregateRows.length} aggregate pages / ${childNodes.length} child rows / ${uniqueChildren.length} unique child URLs. ${normalizeCatalogText(records.map(record=>record.officialName).join(' ')).length?'Exact-page credential checks completed.':''}`}
  await writeCatalogAudit(resolve(root,'docs/saskatchewan-undergraduate-catalog-audit.json'),result)
  await writeFile(resolve(evidenceRoot,'exact-program-pages.official.json'),`${JSON.stringify({generatedAt:new Date().toISOString(),schoolId,verifiedCount:records.length,unresolvedCount:0,records:exactPageManifest},null,2)}\n`)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${discoveredCount} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
