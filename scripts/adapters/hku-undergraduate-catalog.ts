import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliation,
  type CatalogReconciliation,
} from '../lib/catalog-reconciliation'

const schoolId='hku'
const schoolName='The University of Hong Kong'
const catalogUrl='https://admissions.hku.hk/programmes/undergraduate-programmes'
const evidenceDirectory=resolve(process.cwd(),'docs/catalog-evidence/hong-kong/hku')
const auditPath=resolve(evidenceDirectory,'catalog-audit.json')
const refresh=process.argv.includes('--refresh')

type DirectoryRow={name:string;href:string;code:string;faculty:string;studyPeriod:string;type:string}

const decodeEntities=(value:string)=>value
  .replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#039;|&apos;/g,"'")
  .replace(/&ndash;/g,'–').replace(/&mdash;/g,'—').replace(/&nbsp;|&#160;/g,' ')
  .replace(/&#(\d+);/g,(_,code)=>String.fromCodePoint(Number(code)))

const text=(value:string)=>decodeEntities(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())
const absoluteUrl=(value:string)=>{
  const url=new URL(decodeEntities(value),catalogUrl)
  if(url.protocol==='http:')url.protocol='https:'
  return url.href
}
const field=(card:string,className:string)=>text(card.match(new RegExp(`<div class="[^"]*\\b${className}\\b[^"]*">([\\s\\S]*?)<\\/div>`,'i'))?.[1]||'')

const parsePage=(html:string)=>{
  const starts=[...html.matchAll(/<div class="program-content">/g)].map(match=>match.index||0)
  return starts.map((start,index)=>html.slice(start,starts[index+1]??html.length)).map(card=>{
    const href=card.match(/<a\s+href="([^"]+)"[^>]*class="[^"]*link-to-program[^"]*"/i)?.[1]
    const name=field(card,'program-title')
    if(!href||!name)return null
    const columns=[...card.matchAll(/<div class="program-info-col">([\s\S]*?)(?=<div class="program-info-col">|<\/div>\s*<\/div>\s*<\/div>)/gi)].map(match=>match[1])
    const values=new Map(columns.map(column=>[field(column,'content-title'),field(column,'content')]))
    return {name,href:absoluteUrl(href),code:values.get('CODE')||'',faculty:field(card,'faculty'),studyPeriod:values.get('STUDY PERIOD')||'',type:values.get('TYPE')||''}
  }).filter((row):row is DirectoryRow=>Boolean(row))
}

const writeAtomic=async(path:string,value:string)=>{
  await mkdir(dirname(path),{recursive:true})
  const temporary=`${path}.${process.pid}.tmp`
  await writeFile(temporary,value,'utf8')
  await rename(temporary,path)
}

const fetchPage=async(page:number)=>{
  const evidencePath=resolve(evidenceDirectory,`undergraduate-programmes-page-${String(page+1).padStart(2,'0')}.html`)
  if(!refresh){try{return await readFile(evidencePath,'utf8')}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error}}
  const response=await fetch(`${catalogUrl}?page=${page}`,{headers:{'User-Agent':'Mozilla/5.0 (compatible; GlobalPathFinderCatalogMaintainer/1.0)','Accept':'text/html,application/xhtml+xml'},signal:AbortSignal.timeout(60_000)})
  if(!response.ok)throw new Error(`HKU directory page ${page+1}: HTTP ${response.status}`)
  const html=await response.text()
  if(!html.includes('program-content'))throw new Error(`HKU directory page ${page+1}: no programme cards found.`)
  await writeAtomic(evidencePath,html)
  return html
}

const rows:DirectoryRow[]=[]
for(let page=0;page<40;page+=1){
  const pageRows=parsePage(await fetchPage(page))
  if(!pageRows.length){if(page<1)throw new Error('HKU directory returned no first-page programmes.');break}
  rows.push(...pageRows)
}

const exactKeys=new Set<string>()
const uniqueRows=rows.filter(row=>{
  const key=`${row.name}::${row.href}`
  if(exactKeys.has(key))return false
  exactKeys.add(key)
  return true
})

const checkedAt=currentHongKongDate()
const records:UndergraduateProgramIdentity[]=uniqueRows.map((row,index)=>({
  id:`program-${schoolId}-${catalogSlug(`${row.name}-${row.code||index+1}`)}-${String(index+1).padStart(3,'0')}`,
  schoolId,
  officialName:row.name,
  degreeType:row.name.match(/Bachelor of [A-Za-z &]+|Bachelor's degree/i)?.[0]||'Undergraduate degree',
  subjectAreas:catalogSubjectAreas(row.name),
  programUrl:row.href,
  sourceUrl:catalogUrl,
  sourceName:'The University of Hong Kong official Undergraduate Courses directory',
  checkedAt,
  status:'verified-identity',
  discoveryMethod:'official-course-catalog',
  confidence:0.995,
  note:`Exact official directory card${row.code?` (programme code ${row.code})`:''}.${row.type?` ${row.type}.`:''}${row.studyPeriod?` ${row.studyPeriod}.`:''}`,
  canonicalProgramKey:`${row.href}#${catalogSlug(row.name)}-${index+1}`,
  catalogAcademicYear:'2026 current official directory',
  catalogSourceUrl:catalogUrl,
  campus:'Hong Kong',
  attendanceMode:'full-time',
  deliveryMode:'on-campus',
  currentStatus:'current',
}))

const result:CatalogReconciliation={
  schoolId,schoolName,catalogUrl,expectedDomains:['hku.hk','berkeley.edu'],catalogAcademicYear:'2026 current official directory',
  platform:'Official Drupal paginated undergraduate directory',sourceUrls:[catalogUrl,...new Set(records.map(record=>record.programUrl))],checkedAt,
  discoveredCount:records.length,records,exclusions:[],unresolved:[],
  methodology:'Enumerated every programme card across the official Undergraduate Courses directory until the first empty page. Separate named majors shown by HKU are preserved as distinct exact choices even when they share a parent award URL.',
  note:`${records.length} unique official programme/major cards = ${records.length} verified exact undergraduate identities + 0 exclusions + 0 unresolved.`,
}

await writeAtomic(auditPath,`${JSON.stringify({...result,records:records.map(record=>({officialName:record.officialName,programUrl:record.programUrl,note:record.note}))},null,2)}\n`)
await importCatalogReconciliation(result)
process.stdout.write(`${schoolId}: ${records.length} verified + 0 excluded + 0 unresolved.\n`)
