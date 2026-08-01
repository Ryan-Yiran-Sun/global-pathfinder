import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialJsonOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type DrexelInfoBlock={body:string;class:string}
type DrexelProgram={title:string;id:string;college:string;program:string;infoBlocks:DrexelInfoBlock[]}
type DrexelResponse={request:{page:number;perPage:number};totalResults:number;results:DrexelProgram[]}

const schoolId='catalog-united-states-53'
const schoolName='Drexel University'
const catalogUrl='https://drexel.edu/academics/undergrad-programs'
const apiBase='https://drexel.edu/api/du/search'
const pageId='{0D72043A-4302-411D-94F1-605178A129E0}'
const checkedAt=currentHongKongDate()
const bachelorAward=/\b(?:BA|BS|BArch|BSAE|BSBA|BSBAE|BSCE|BSCHE|BSCIV|BSCS|BSCST|BSDS|BSEE|BSENE|BSET|BSME|BSMSE|BSN)\b/

const decodeHtml=(value:string)=>value.replace(/&amp;/g,'&').replace(/&rsquo;/g,"'").replace(/&nbsp;/g,' ').trim()
const linksFrom=(row:DrexelProgram)=>row.infoBlocks.flatMap(block=>[...block.body.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map(match=>({
  url:decodeHtml(match[1]),
  label:decodeHtml(match[2].replace(/<[^>]+>/g,' ')).replace(/\s+/g,' '),
})))

const bachelorProgramUrl=(row:DrexelProgram)=>{
  const candidates=linksFrom(row).filter(link=>/^https?:\/\//.test(link.url)&&/catalog\.drexel\.edu\/undergraduate\//i.test(link.url))
  const undergraduate=candidates.find(link=>!/(?:minor|certificate)/i.test(`${link.label} ${link.url}`))||candidates[0]
  return undergraduate?canonicalCatalogUrl(undergraduate.url.replace(/^http:/,'https:')):catalogUrl
}

const main=async()=>{
  const school=allSchools.find(record=>record.id===schoolId)
  if(!school||school.name!==schoolName)throw new Error('Drexel University identity mismatch.')
  const refresh=process.argv.includes('--refresh')
  const pages=await Promise.all([1,2,3,4].map(async page=>{
    const url=`${apiBase}?pageId=${encodeURIComponent(pageId)}&page=${page}&perPage=50&sortBy=relevance&sortOrder=asc`
    const evidencePath=resolve(process.cwd(),`docs/catalog-evidence/drexel/current-undergraduate-api-page-${page}.json`)
    return JSON.parse(await readOfficialJsonOrEvidence(url,evidencePath,refresh,{minLength:500})) as DrexelResponse
  }))
  if(pages.some((page,index)=>page.totalResults!==192||page.request.page!==index+1||page.request.perPage!==50))throw new Error('Drexel official API denominator or pagination metadata drifted.')
  const rows=pages.flatMap(page=>page.results)
  if(rows.length!==192||new Set(rows.map(row=>row.id)).size!==192)throw new Error(`Drexel API reconciliation drift: ${rows.length} rows / ${new Set(rows.map(row=>row.id)).size} unique IDs.`)

  const accepted=rows.filter(row=>bachelorAward.test(row.program))
  const excludedRows=rows.filter(row=>!bachelorAward.test(row.program))
  const exclusions=excludedRows.map(row=>({
    officialName:row.title,
    url:catalogUrl,
    reason:/Undeclared/i.test(row.program)?'Official API row is an undeclared exploratory entry, not an awarded bachelor program':'Official API row lists only minor or certificate availability and no bachelor award code',
  }))
  const records=accepted.map((row,index):UndergraduateProgramIdentity=>{
    const programUrl=bachelorProgramUrl(row)
    return {
      id:`program-${schoolId}-${catalogSlug(row.title)}-${String(index+1).padStart(3,'0')}`,
      schoolId,
      officialName:row.title,
      degreeType:`Bachelor-bearing program (${row.program})`,
      subjectAreas:catalogSubjectAreas(row.title),
      programUrl,
      sourceUrl:catalogUrl,
      sourceName:`${schoolName} official undergraduate programs API`,
      checkedAt,
      status:'verified-identity',
      discoveryMethod:'official-api',
      confidence:.99,
      note:`Exact official API identity. Award/option field: ${row.program}. College: ${row.college||'Not stated in API'}.`,
      canonicalProgramKey:row.id,
      catalogAcademicYear:'Live official directory checked 2026-07-31',
      catalogSourceUrl:catalogUrl,
      campus:school.city,
      teachingLanguage:['English'],
      attendanceMode:'unknown',
      deliveryMode:'unknown',
      currentStatus:'current',
    }
  })
  const sourceUrls=[catalogUrl,...[1,2,3,4].map(page=>`${apiBase}?pageId=${encodeURIComponent(pageId)}&page=${page}&perPage=50&sortBy=relevance&sortOrder=asc`)]
  const result:CatalogReconciliation={
    schoolId,schoolName,catalogUrl,expectedDomains:['drexel.edu','catalog.drexel.edu'],catalogAcademicYear:'Live official directory checked 2026-07-31',platform:'Drexel official paginated undergraduate program API',sourceUrls,checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],
    methodology:'Fetched and reconciled all four pages exposed by the official undergraduate-program API. The API reported 192 total results and returned 192 unique Sitecore IDs. Rows with an explicit bachelor award code are retained; rows containing only minor/certificate availability or undeclared exploration are explicit exclusions.',
    note:`${rows.length} unique official API identities = ${records.length} bachelor-bearing identities + ${exclusions.length} non-bachelor exclusions + 0 unresolved.`,
  }
  await writeCatalogAudit(resolve(process.cwd(),'docs/drexel-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName} catalog complete: ${records.length} verified + ${exclusions.length} excluded + 0 unresolved = ${rows.length} official API rows.\n`)
}

await main()
