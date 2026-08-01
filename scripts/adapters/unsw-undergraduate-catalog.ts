import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  catalogSlug,
  catalogSubjectAreas,
  importCatalogReconciliation,
  type CatalogExclusion,
  type CatalogReconciliation,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'
import { reconcileUnswBrowserCatalog, type UnswBrowserCatalogEvidence } from '../lib/unsw-catalog-reconciliation'

const schoolId='unsw'
const schoolName='UNSW Sydney'
const root=process.cwd()
const evidencePath=resolve(root,'docs/catalog-evidence/unsw/undergraduate-browser-results.json')

const fieldValue=(items:string[]|undefined,label:string)=>items?.find(item=>item.toLowerCase().startsWith(label.toLowerCase()))?.slice(label.length).trim()

const main=async()=>{
  const evidence=JSON.parse(await readFile(evidencePath,'utf8')) as UnswBrowserCatalogEvidence
  const rows=reconcileUnswBrowserCatalog(evidence)
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,row] of rows.entries()){
    if(!/^Bachelor\b/i.test(row.officialName)){
      exclusions.push({officialName:row.officialName,url:row.programUrl,reason:/^Diploma\b/i.test(row.officialName)?'Official Undergraduate-filter row is a diploma/pathway, not a bachelor award':'Official Undergraduate-filter row does not identify a bachelor award'})
      continue
    }
    const campus=fieldValue(row.detailItems,'Campus')
    const delivery=fieldValue(row.detailItems,'Delivery mode')
    records.push({
      id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,
      schoolId,
      officialName:row.officialName,
      degreeType:'Bachelor degree',
      subjectAreas:catalogSubjectAreas(row.officialName),
      programUrl:row.programUrl,
      sourceUrl:evidence.sourceUrl,
      sourceName:'UNSW official Degree Finder Undergraduate result collection',
      checkedAt:evidence.checkedAt,
      status:'verified-identity',
      discoveryMethod:'official-course-catalog',
      confidence:.99,
      note:`Exact current bachelor identity retained from the official Degree Finder Undergraduate filter. Official result faculty: ${row.faculty||'not stated'}. Summary: ${row.summary||'not stated'}. Browser pagination evidence preserves the published total and every result page; fees and application fields remain separate field-level verification work.`,
      canonicalProgramKey:row.programUrl,
      catalogAcademicYear:'2026 live Degree Finder',
      catalogSourceUrl:evidence.sourceUrl,
      campus:campus||'Campus depends on the exact program page',
      teachingLanguage:['English'],
      attendanceMode:/F\/T|full.?time/i.test(fieldValue(row.detailItems,'Duration')||'')?'full-time':'unknown',
      deliveryMode:/face-to-face|campus|blended/i.test(delivery||'')?'on-campus':/online|distance/i.test(delivery||'')?'online':'unknown',
      currentStatus:'current',
    })
  }
  const result:CatalogReconciliation={
    schoolId,schoolName,catalogUrl:evidence.sourceUrl,expectedDomains:['unsw.edu.au','unsw-search.funnelback.squiz.cloud'],catalogAcademicYear:'2026 live Degree Finder',platform:'UNSW AEM Degree Finder backed by first-party configured Funnelback',sourceUrls:[evidence.sourceUrl,evidence.endpoint],checkedAt:evidence.checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],
    methodology:'Loaded the official Degree Finder with the Undergraduate filter, used the site’s published Funnelback pagination protocol, traversed all 21 result pages, cached each displayed exact title and canonical UNSW undergraduate detail URL, required the official total to equal all 203 unique URLs, retained every Bachelor award and explicitly excluded each diploma/preparation pathway returned inside the Undergraduate filter.',
    note:`The official live Undergraduate filter reconciles ${rows.length} unique exact detail URLs as ${records.length} bachelor identities plus ${exclusions.length} explicit non-bachelor exclusions and zero unresolved. The broader 484 view-all value is not used as the Undergraduate denominator. Raw page-level browser evidence is cached for offline parser replay.`,
  }
  await writeCatalogAudit(resolve(root,'docs/unsw-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${rows.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved\n`)
}

await main()
