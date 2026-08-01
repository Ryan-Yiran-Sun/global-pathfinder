import { copyFile, mkdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type SitemapRow={url:string;code:string;version:number}

const schoolId='catalog-australia-11'
const schoolName='Curtin University'
const catalogUrl='https://handbook.curtin.edu.au/sitemap.xml'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/curtin/handbook-sitemap.official.xml')
const fallbackEvidencePath='/tmp/curtin-handbook-sitemap.xml'
const expectedPublishedRows=1260
const expectedCurrentCourseCodes=754

const decode=(value:string)=>value.replace(/&amp;/g,'&').replace(/&#39;|&apos;/g,"'").replace(/&quot;/g,'"').trim()
const titleFromUrl=(url:string)=>{
  const slug=decodeURIComponent(url.split('/').at(-1)||'').replace(/^course-ug-/,'').replace(/--[a-z0-9-]+v\d+$/i,'')
  return slug.split('-').filter(Boolean).map(word=>/^(?:and|of|in|for|with|the)$/i.test(word)?word.toLowerCase():word.toUpperCase()==='LLB'?'LLB':word.charAt(0).toUpperCase()+word.slice(1)).join(' ')
}
const exclusionReason=(url:string)=>{
  const slug=url.split('/').at(-1)||''
  if(/undergraduate-certificate/i.test(slug))return 'Current official undergraduate Handbook identity is an Undergraduate Certificate, not a Bachelor award'
  if(/associate-degree/i.test(slug))return 'Current official undergraduate Handbook identity is an Associate Degree, not a Bachelor award'
  if(/(?:^|-)diploma-/i.test(slug))return 'Current official undergraduate Handbook identity is a Diploma, not a Bachelor award'
  if(/(?:major|minor|specialisation|stream)/i.test(slug))return 'Current official undergraduate Handbook identity is a major, minor, specialisation, or stream component rather than a standalone Bachelor award'
  return 'Current official undergraduate Handbook identity does not identify a standalone Bachelor award'
}

const loadEvidence=async()=>{
  try{return await readFile(evidencePath,'utf8')}catch{
    await mkdir(dirname(evidencePath),{recursive:true})
    await copyFile(fallbackEvidencePath,evidencePath)
    return readFile(evidencePath,'utf8')
  }
}

const main=async()=>{
  const xml=await loadEvidence()
  if(!/<urlset[^>]+sitemaps\.org\/schemas\/sitemap/i.test(xml))throw new Error(`${schoolName}: evidence is not the official Handbook sitemap.`)
  const published=[...xml.matchAll(/<loc>(https:\/\/handbook\.curtin\.edu\.au\/courses\/course-ug-[^<]+)<\/loc>/gi)].map(match=>canonicalCatalogUrl(decode(match[1])))
  if(published.length!==expectedPublishedRows||new Set(published).size!==expectedPublishedRows)throw new Error(`${schoolName}: expected ${expectedPublishedRows} unique published undergraduate revision URLs, received ${published.length} rows and ${new Set(published).size} unique URLs.`)
  const parsed:SitemapRow[]=published.map(url=>{
    const match=url.match(/--([a-z0-9-]+)v(\d+)$/i)
    if(!match)throw new Error(`${schoolName}: unparseable official course revision URL ${url}`)
    return {url,code:match[1].toUpperCase(),version:Number(match[2])}
  })
  const currentByCode=new Map<string,SitemapRow>()
  for(const row of parsed){const prior=currentByCode.get(row.code);if(!prior||row.version>prior.version)currentByCode.set(row.code,row)}
  const current=[...currentByCode.values()].sort((a,b)=>a.code.localeCompare(b.code))
  if(current.length!==expectedCurrentCourseCodes)throw new Error(`${schoolName}: expected ${expectedCurrentCourseCodes} current course-code identities after official version reconciliation, received ${current.length}.`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,row] of current.entries()){
    const officialName=titleFromUrl(row.url)
    if(!/\/course-ug-bachelor-/i.test(row.url)){
      exclusions.push({officialName,url:row.url,reason:exclusionReason(row.url)})
      continue
    }
    records.push({
      id:`program-curtin-${String(index+1).padStart(3,'0')}-${catalogSlug(officialName)}`,
      schoolId,
      officialName,
      degreeType:/\bBachelor\b.*\bBachelor\b/i.test(officialName)?'Combined bachelor degree':/Honours/i.test(officialName)?'Bachelor honours degree':'Bachelor degree',
      subjectAreas:catalogSubjectAreas(officialName),
      programUrl:row.url,
      sourceUrl:catalogUrl,
      sourceName:'Curtin University official Handbook sitemap',
      checkedAt,
      status:'verified-identity',
      discoveryMethod:'official-course-catalog',
      confidence:.98,
      note:`Exact Bachelor-awarding identity retained from Curtin's complete official Handbook sitemap. Handbook course code: ${row.code}; current published revision: v${row.version}. The highest published revision for each stable official course code is retained once. Fees, availability and applicant-specific requirements remain separate field-level evidence.`,
      canonicalProgramKey:`curtin:${row.code}`,
      catalogAcademicYear:`Curtin Handbook live sitemap checked ${checkedAt}`,
      catalogSourceUrl:catalogUrl,
      campus:'Confirm on exact current offering page',
      teachingLanguage:['English'],
      attendanceMode:'unknown',
      deliveryMode:'unknown',
      currentStatus:'current',
    })
  }
  if(records.length+exclusions.length!==expectedCurrentCourseCodes)throw new Error(`${schoolName}: reconciliation invariant failed.`)
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['handbook.curtin.edu.au','curtin.edu.au'],catalogAcademicYear:`Curtin Handbook live sitemap checked ${checkedAt}`,platform:'Curtin complete official Handbook sitemap with course-code revision reconciliation',sourceUrls:[catalogUrl],checkedAt,discoveredCount:expectedCurrentCourseCodes,records,exclusions,unresolved:[],methodology:`Captured every ${expectedPublishedRows} course-ug revision URL in Curtin's official Handbook sitemap, parsed its stable official course code and explicit vN revision, retained the highest published revision once for each of ${expectedCurrentCourseCodes} course codes, retained every current URL whose official identity begins Bachelor, and assigned every other current undergraduate certificate, associate degree, diploma, component or non-award identity an explicit exclusion.`,note:`${expectedCurrentCourseCodes} current official undergraduate course-code identities = ${records.length} verified Bachelor identities + ${exclusions.length} explicit non-Bachelor/component exclusions + 0 unresolved. ${expectedPublishedRows-expectedCurrentCourseCodes} superseded vN revision URLs were reconciled by stable official course code rather than counted as current duplicate programmes.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/curtin-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${expectedCurrentCourseCodes} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved (${expectedPublishedRows} published revisions reconciled).\n`)
}

await main()
