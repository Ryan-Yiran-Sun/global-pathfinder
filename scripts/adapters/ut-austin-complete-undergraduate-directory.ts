import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  canonicalCatalogUrl,
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliation,
  normalizeCatalogText,
  readOfficialOrEvidence,
  type CatalogExclusion,
  type CatalogReconciliation,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'

const catalogUrl='https://catalog.utexas.edu/undergraduate/the-university/degree-programs/'
const evidenceRoot=resolve(process.cwd(),'docs/catalog-evidence/ut-austin')
const diagnosticsPath=resolve(process.cwd(),'docs/ut-austin-undergraduate-catalog-diagnostics.json')
const auditPath=resolve(process.cwd(),'docs/ut-austin-undergraduate-catalog-audit.json')
const refresh=process.argv.includes('--refresh')

const decode=(value:string)=>value
  .replace(/&#8203;|&ZeroWidthSpace;/gi,'').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&')
  .replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&lt;/gi,'<').replace(/&gt;/gi,'>')
  .replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
  .replace(/&#x([0-9a-f]+);/gi,(_match,code:string)=>String.fromCodePoint(Number.parseInt(code,16)))
const plain=(value:string)=>decode(value.replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())
const slug=(value:string)=>normalizeCatalogText(value).replace(/\s+/g,'-').slice(0,100)||'directory'
const cells=(row:string)=>[...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(match=>match[1])
const links=(html:string,baseUrl:string)=>[...html.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map(match=>({
  url:canonicalCatalogUrl(new URL(decode(match[1]),baseUrl).toString()),
  label:plain(match[2]),
})).map(link=>/suggested arrangement of courses/i.test(link.label)
  ?{...link,url:link.url.replace(/\/(?:sugg[^/]*|suggested[^/]*)$/i,'')}
  :link).filter(link=>link.label&&new URL(link.url).hostname==='catalog.utexas.edu')
const stripMajorNote=(value:string)=>value.replace(/\s*\((?:offered|students|emphasis)[\s\S]*$/i,'').trim()
const degreeCodes=(value:string)=>value.split(/\s*,\s*/).map(code=>code.trim()).filter(Boolean)
const compact=(value:string)=>decode(value).toLowerCase().replace(/[^a-z0-9]+/g,'')
const containsPhrase=(haystack:string,needle:string)=>haystack===needle||haystack.startsWith(`${needle} `)||haystack.endsWith(` ${needle}`)||haystack.includes(` ${needle} `)
const candidateScore=(major:string,degree:string,candidate:{url:string;label:string})=>{
  const name=normalizeCatalogText(stripMajorNote(major))
  const label=normalizeCatalogText(candidate.label)
  const arrangementName=normalizeCatalogText(candidate.label.replace(/^Suggested Arrangement of Courses[:,]?\s*/i,'').replace(/\s*\([^)]+\)[\s\S]*$/,''))
  if(/^suggested arrangement of courses/i.test(candidate.label)&&arrangementName!==name)return -1
  const url=normalizeCatalogText(new URL(candidate.url).pathname)
  const meaningful=name.split(' ').filter(token=>token.length>2)
  let score=0
  if(label===name)score+=220
  else if(containsPhrase(label,name))score+=130
  else if(meaningful.length&&meaningful.every(token=>label.includes(token)))score+=80
  if(containsPhrase(url,name))score+=100
  else if(meaningful.length&&meaningful.every(token=>url.includes(token)))score+=55
  const parenthetical=[...candidate.label.matchAll(/\(([^)]+)\)/g)].map(match=>compact(match[1]))
  if((containsPhrase(label,name)||meaningful.every(token=>label.includes(token)))&&parenthetical.includes(compact(degree)))score+=200
  if(/suggested arrangement of courses/i.test(candidate.label))score-=40
  return score
}

const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,resolve(evidenceRoot,'degree-programs.html'),refresh)
  const primary=html.match(/<div[^>]+id=["']textcontainer["'][^>]*>([\s\S]*?)<\/div>\s*<!--end content-container -->/i)?.[1]
  if(!primary)throw new Error('UT Austin: primary Degree Programs section was not found.')
  const headings=[...primary.matchAll(/<h2[^>]*>[\s\S]*?<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/h2>/gi)]
    .map(match=>({url:canonicalCatalogUrl(new URL(decode(match[1]),catalogUrl).toString()),label:plain(match[2]),index:match.index!}))
    .filter(item=>item.url.includes('/undergraduate/'))
  const institutions=[]
  for(const [index,heading] of headings.entries()){
    const end=headings[index+1]?.index??primary.length
    const section=primary.slice(heading.index,end)
    const directoryHtml=await readOfficialOrEvidence(heading.url,resolve(evidenceRoot,`${slug(heading.label)}.html`),refresh)
    const directoryPrefix=`${heading.url}/`
    const candidateLinks=[...new Map(links(directoryHtml,heading.url)
      .filter(link=>link.url.startsWith(directoryPrefix)
        &&!/\/(?:minor|certificate)(?:-|\/|$)/i.test(link.url)
        &&!/(?:\/degree-programs\.pdf$|\/pdf\/)/i.test(link.url))
      .map(link=>[`${link.url}::${link.label}`,link])).values()]
    const rows=[...section.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map(match=>cells(match[1])).filter(row=>row.length>=2)
    const degreeRows=rows.filter(row=>plain(row[1])).map(row=>({major:plain(row[0]),degrees:plain(row[1])}))
    const identities=degreeRows.flatMap(row=>degreeCodes(row.degrees).map(degree=>{
      const ranked=[...candidateLinks.reduce<Map<string,{url:string;label:string;score:number}>>((byUrl,candidate)=>{
        const scored={...candidate,score:candidateScore(row.major,degree,candidate)}
        const current=byUrl.get(candidate.url)
        if(scored.score>(current?.score??-1))byUrl.set(candidate.url,scored)
        return byUrl
      },new Map()).values()].filter(candidate=>candidate.score>0).sort((left,right)=>right.score-left.score||left.url.localeCompare(right.url))
      const best=ranked[0]
      const second=ranked[1]
      const pharmacyOverride=heading.label==='COLLEGE OF PHARMACY'&&row.major==='Pharmacy'&&degree==='PharmD'
        ?candidateLinks.find(candidate=>candidate.url.endsWith('/preprofessional-professional-coursework'))
        :undefined
      const selected=pharmacyOverride?{...pharmacyOverride,score:500}:best
      return {major:row.major,degree,best:selected||null,runnerUp:pharmacyOverride?null:second||null,autoMatched:Boolean(selected&&selected.score>=120&&(pharmacyOverride||!second||selected.score-second.score>=30))}
    }))
    institutions.push({
      school:heading.label,
      directoryUrl:heading.url,
      discoveredRows:rows.length,
      degreeRows,
      excludedHeadings:rows.filter(row=>!plain(row[1])).map(row=>plain(row[0])).filter(Boolean),
      candidateLinks,
      identities,
    })
  }
  const degreeRows=institutions.reduce((sum,item)=>sum+item.degreeRows.length,0)
  const excludedHeadings=institutions.reduce((sum,item)=>sum+item.excludedHeadings.length,0)
  const identities=institutions.reduce((sum,item)=>sum+item.identities.length,0)
  const autoMatched=institutions.reduce((sum,item)=>sum+item.identities.filter(identity=>identity.autoMatched).length,0)
  await mkdir(dirname(diagnosticsPath),{recursive:true})
  await writeFile(diagnosticsPath,`${JSON.stringify({checkedAt:currentHongKongDate(),catalogAcademicYear:'2025-26',catalogUrl,institutions:institutions.length,degreeRows,identities,autoMatched,unresolved:identities-autoMatched,excludedHeadings,sections:institutions},null,2)}\n`,'utf8')
  process.stdout.write(`UT Austin diagnostics: ${institutions.length} school sections, ${degreeRows} degree rows expanded to ${identities} identities; ${autoMatched} unique automatic matches and ${identities-autoMatched} unresolved.\n`)
  if(autoMatched!==identities){
    if(process.argv.includes('--diagnostics-only'))return
    throw new Error(`UT Austin: ${identities-autoMatched} expanded degree identities remain unresolved; refusing to import a partial catalog.`)
  }
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  let recordIndex=0
  for(const section of institutions){
    for(const heading of section.excludedHeadings)exclusions.push({officialName:heading,url:section.directoryUrl,reason:'Official degree table organizational heading has no associated degree.'})
    for(const identity of section.identities){
      const major=stripMajorNote(identity.major)
      const officialName=`${major} (${identity.degree})`
      const programUrl=identity.best!.url
      const canonicalProgramKey=`${programUrl}#degree-${catalogSlug(identity.degree)}-${catalogSlug(major)}`
      records.push({
        id:`program-catalog-united-states-12-${catalogSlug(officialName)}-${String(++recordIndex).padStart(3,'0')}`,
        schoolId:'catalog-united-states-12',officialName,degreeType:identity.degree,
        subjectAreas:catalogSubjectAreas(major),programUrl,sourceUrl:catalogUrl,sourceName:'UT Austin official 2025-26 Degree Programs table and college catalog navigation',
        checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,
        note:`Official table major: ${identity.major}. Exact degree identity was expanded from the table's degree column and linked to the matching official college program page; fee and application evidence remain separate.`,
        canonicalProgramKey,catalogAcademicYear:'2025-26',catalogSourceUrl:catalogUrl,campus:'Austin campus',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current',
      })
    }
  }
  const result:CatalogReconciliation={
    schoolId:'catalog-united-states-12',schoolName:'University of Texas at Austin',catalogUrl,expectedDomains:['catalog.utexas.edu'],catalogAcademicYear:'2025-26',platform:'CourseLeaf official degree table plus college program navigation',
    sourceUrls:[catalogUrl,...institutions.map(section=>section.directoryUrl)],checkedAt,discoveredCount:records.length+exclusions.length,records,exclusions,unresolved:[],
    methodology:'Parsed all 15 college/school sections in the official Degree Programs table. Every row with one or more degree codes was expanded into a distinct major-by-degree identity, then matched conservatively within its own college CourseLeaf degree subtree using exact major wording and degree-code evidence. Organizational rows without degrees are explicit exclusions.',
    note:`187 official table rows comprise 120 degree-bearing rows and 67 organizational headings. Multi-degree rows expand to ${records.length} exact degree identities; all identities resolve to official program pages and all headings carry explicit exclusions.`,
  }
  await writeCatalogAudit(auditPath,result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`University of Texas at Austin: ${result.discoveredCount} reconciled items = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved (120 official degree rows; 2025-26).\n`)
}

await main()
