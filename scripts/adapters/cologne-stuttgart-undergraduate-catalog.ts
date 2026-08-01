import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  canonicalCatalogUrl,
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliation,
  readOfficialOrEvidence,
  type CatalogReconciliation,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'

type Institution='cologne'|'stuttgart'
type Row={officialName:string;degreeType:string;programUrl:string;undergraduate:boolean}

const root=process.cwd()
const refresh=process.argv.includes('--refresh')
const institution=process.argv.find(value=>value.startsWith('--institution='))?.slice(14) as Institution|undefined
if(!institution||!['cologne','stuttgart'].includes(institution))throw new Error('Usage: tsx scripts/adapters/cologne-stuttgart-undergraduate-catalog.ts --institution=cologne|stuttgart [--refresh]')

const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&nbsp;/gi,' ').replace(/&auml;/gi,'ä').replace(/&ouml;/gi,'ö').replace(/&uuml;/gi,'ü').replace(/&szlig;/gi,'ß').replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

export const parseCologneDirectory=(html:string):Row[]=>[...html.matchAll(/<a class=["']c-card__link["'] href=["']([^"']+\?app=true&amp;id=\d+)["']>([\s\S]*?)<\/a>/gi)].map(match=>{
  const officialName=text(match[2])
  const degreeType=officialName.split(',').slice(1).join(',').trim()||'Credential published in official directory'
  return {
    officialName,
    degreeType,
    programUrl:canonicalCatalogUrl(decode(match[1])),
    undergraduate:/Bachelor|Staatsexamen|Erste Prüfung/i.test(officialName)&&!/Master/i.test(officialName),
  }
})

export const parseStuttgartDirectory=(html:string):Row[]=>{
  const rows=[...html.matchAll(/<article class=["']studienkurzinfo["']\s+([^>]+)>[\s\S]*?<a href=["']([^"']+)["']>[\s\S]*?<h5>([\s\S]*?)<\/h5>[\s\S]*?<small>([\s\S]*?)<\/small>[\s\S]*?<\/article>/gi)].map(match=>{
    const credential=match[1].match(/data-abschluss=["']([^"']*)["']/i)?.[1]||''
    return {officialName:text(match[3]),degreeType:text(match[4]),programUrl:canonicalCatalogUrl(match[2]),undergraduate:/^b\.(?:a|sc)\.$/i.test(credential)}
  })
  return [...new Map(rows.map(row=>[row.programUrl,row])).values()]
}

const configurations={
  cologne:{
    schoolId:'catalog-germany-10',schoolName:'University of Cologne',catalogUrl:'https://studieninteressierte.uni-koeln.de/studienangebot/index_ger.html',expectedDomains:['uni-koeln.de'],expectedTotal:374,expectedUndergraduate:160,campus:'Cologne',
    parse:parseCologneDirectory,
    evidence:'docs/catalog-evidence/germany/cologne/official-complete-directory.html',
    platform:'University of Cologne official institution-wide degree finder',
  },
  stuttgart:{
    schoolId:'catalog-germany-15',schoolName:'University of Stuttgart',catalogUrl:'https://www.uni-stuttgart.de/en/study/study-programs/',expectedDomains:['uni-stuttgart.de'],expectedTotal:169,expectedUndergraduate:65,campus:'Stuttgart',
    parse:parseStuttgartDirectory,
    evidence:'docs/catalog-evidence/germany/stuttgart/official-complete-directory.html',
    platform:'University of Stuttgart official All study programs directory',
  },
} as const

const main=async()=>{
  const configuration=configurations[institution]
  const html=await readOfficialOrEvidence(configuration.catalogUrl,resolve(root,configuration.evidence),refresh,{minLength:300_000,timeoutMs:90_000})
  const rows=configuration.parse(html)
  const undergraduate=rows.filter(row=>row.undergraduate)
  const excluded=rows.filter(row=>!row.undergraduate)
  if(rows.length!==configuration.expectedTotal||undergraduate.length!==configuration.expectedUndergraduate)throw new Error(`${configuration.schoolName}: expected ${configuration.expectedTotal} official routes / ${configuration.expectedUndergraduate} undergraduate; found ${rows.length} / ${undergraduate.length}.`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=undergraduate.map((row,index)=>({
    id:`program-${configuration.schoolId}-${catalogSlug(`${row.officialName}-${new URL(row.programUrl).searchParams.get('id')||new URL(row.programUrl).pathname}`)}-${String(index+1).padStart(3,'0')}`,
    schoolId:configuration.schoolId,
    officialName:row.officialName,
    degreeType:row.degreeType,
    subjectAreas:catalogSubjectAreas(row.officialName),
    programUrl:row.programUrl,
    sourceUrl:configuration.catalogUrl,
    sourceName:`${configuration.schoolName} official complete degree directory`,
    checkedAt,
    status:'verified-identity',
    discoveryMethod:'official-course-catalog',
    confidence:.99,
    note:'Exact current undergraduate route from the official institution-wide degree directory. Graduate and continuing-education routes remain explicit exclusions. Fees and application requirements require separate field-level evidence.',
    canonicalProgramKey:row.programUrl,
    catalogAcademicYear:'Current live directory checked 2026-07-31',
    catalogSourceUrl:configuration.catalogUrl,
    campus:configuration.campus,
    attendanceMode:'full-time',
    deliveryMode:'on-campus',
    currentStatus:'current',
  }))
  const result:CatalogReconciliation={
    schoolId:configuration.schoolId,
    schoolName:configuration.schoolName,
    catalogUrl:configuration.catalogUrl,
    expectedDomains:configuration.expectedDomains,
    catalogAcademicYear:'Current live directory checked 2026-07-31',
    platform:configuration.platform,
    sourceUrls:[configuration.catalogUrl,...rows.map(row=>row.programUrl)],
    checkedAt,
    discoveredCount:rows.length,
    records,
    exclusions:excluded.map(row=>({officialName:row.officialName,url:row.programUrl,reason:`Official directory credential (${row.degreeType}) is not an undergraduate-entry award.`})),
    unresolved:[],
    methodology:`Enumerated every unique exact route in the official institution-wide degree directory, classified undergraduate entry only from the credential published by the directory, retained each official route URL, and reconciled the complete denominator before import.`,
    note:`${rows.length} official routes = ${records.length} verified exact undergraduate identities + ${excluded.length} explicit non-undergraduate exclusions + 0 unresolved.`,
  }
  await writeCatalogAudit(resolve(root,`docs/catalog-evidence/germany/${institution}/catalog-audit.json`),result)
  await importCatalogReconciliation(result)
  process.stdout.write(`${configuration.schoolName}: ${rows.length} = ${records.length} verified + ${excluded.length} excluded + 0 unresolved.\n`)
}

await main()
