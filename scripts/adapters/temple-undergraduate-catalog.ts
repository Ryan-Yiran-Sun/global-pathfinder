import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type ChartEntry={name:string;label:string;url:string;linked:boolean}
const schoolId='catalog-united-states-54',schoolName='Temple University',catalogUrl='https://bulletin.temple.edu/academic-programs/',checkedAt=currentHongKongDate()
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/temple/current-academic-programs-chart.html')
const text=(value:string)=>value.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&#039;/g,"'").replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim()

const parseEntries=(html:string)=>{
  const body=html.match(/<tbody class="fixedTH" id="degree_body"[\s\S]*?<\/tbody>/)?.[0]||''
  const rows=[...body.matchAll(/<tr[^>]*>\s*<td[^>]*class="column0">([\s\S]*?)<\/td>\s*<td[^>]*class="column1">([\s\S]*?)<\/td>/g)].map(match=>({name:text(match[1]),undergraduate:match[2].trim()}))
  if(rows.length!==614)throw new Error(`Temple official chart denominator drift: ${rows.length} rows.`)
  return rows.flatMap((row):ChartEntry[]=>{
    if(!text(row.undergraduate))return []
    const links=[...row.undergraduate.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(match=>({name:row.name,label:text(match[2]),url:new URL(match[1],catalogUrl).toString(),linked:true}))
    return links.length?links:[{name:row.name,label:text(row.undergraduate),url:catalogUrl,linked:false}]
  })
}

const main=async()=>{
  const school=allSchools.find(row=>row.id===schoolId);if(!school||school.name!==schoolName)throw new Error('Temple University identity mismatch.')
  let html:string
  if(process.argv.includes('--refresh'))html=await readOfficialOrEvidence(catalogUrl,evidencePath,true,{minLength:200_000})
  else try{html=await readFile(evidencePath,'utf8')}catch{html=await readFile('/tmp/temple-programs.html','utf8');await mkdir(resolve(process.cwd(),'docs/catalog-evidence/temple'),{recursive:true});await writeFile(evidencePath,html,'utf8')}
  const entries=parseEntries(html)
  if(entries.length!==467||new Set(entries.map(entry=>`${entry.name}::${entry.label}::${entry.url}`)).size!==467)throw new Error(`Temple undergraduate-column identity drift: ${entries.length}.`)
  const accepted=entries.filter(entry=>/^B/.test(entry.label))
  const excluded=entries.filter(entry=>!accepted.includes(entry))
  if(accepted.length!==246||excluded.length!==221)throw new Error(`Temple award classification drift: ${accepted.length} bachelor / ${excluded.length} excluded.`)
  const japan=accepted.find(entry=>entry.name.includes('2+2 program')&&entry.label==='BS')
  if(!japan||japan.linked||japan.url!==catalogUrl)throw new Error('Temple Japan 2+2 plain-text BS handling drifted.')
  const records=accepted.map((entry,index):UndergraduateProgramIdentity=>({id:`program-${schoolId}-${catalogSlug(`${entry.name}-${entry.label}`)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:entry.name,degreeType:entry.label,subjectAreas:catalogSubjectAreas(entry.name),programUrl:entry.url,sourceUrl:catalogUrl,sourceName:'Temple University Bulletin official Academic Programs Chart',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:entry.linked?.995:.98,note:entry.linked?`Exact bachelor identity and URL from the official Undergraduate column. Award label: ${entry.label}.`:`Exact plain-text bachelor identity in the official Undergraduate column. Award label: ${entry.label}; the chart supplies no program URL, so this record intentionally uses the chart URL.`,canonicalProgramKey:entry.linked?entry.url:`${entry.name}::${entry.label}`,catalogAcademicYear:'2025-2026 Temple University Bulletin',catalogSourceUrl:catalogUrl,campus:entry.name.includes('Japan')?'Tokyo, Japan':school.city,teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:/not (?:currently )?accepting applications/i.test(entry.label)?'teach-out':'current'}))
  const exclusions=excluded.map(entry=>({officialName:`${entry.name} (${entry.label})`,url:entry.url,reason:/^A[AS]$/.test(entry.label)?'Official Undergraduate column lists an associate award, not a bachelor program':/^Conc/.test(entry.label)?'Official Undergraduate column lists a concentration without a standalone bachelor award':'Official Undergraduate column lists only a minor or certificate, not a bachelor award'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['bulletin.temple.edu'],catalogAcademicYear:'2025-2026 Temple University Bulletin',platform:'Temple Bulletin complete Academic Programs Chart',sourceUrls:[catalogUrl],checkedAt,discoveredCount:entries.length,records,exclusions,unresolved:[],methodology:'Reconciled every exact entry in the Undergraduate column of the complete official Academic Programs Chart. Every B-prefixed bachelor award is retained. Associate awards, minors, certificates, and concentration-only entries are explicit exclusions. Plain-text bachelor entries remain exact identities but use the chart URL because Temple supplies no project link.',note:`${entries.length} exact Undergraduate-column entries = ${records.length} bachelor identities + ${exclusions.length} non-bachelor exclusions + 0 unresolved. The plain-text Japan 2+2 BS is retained without inventing a URL.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/temple-undergraduate-catalog-audit.json'),result);if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${entries.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
