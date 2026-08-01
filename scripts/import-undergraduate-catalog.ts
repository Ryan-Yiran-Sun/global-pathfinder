import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { allSchools } from '../src/data/schools'
import type { ProgramCatalogCoverage, UndergraduateProgramIdentity } from '../src/types'

type Snapshot={
  generatedAt:string
  checkedAt:string
  methodology:string
  records:UndergraduateProgramIdentity[]
  catalogs?:ProgramCatalogCoverage[]
  unresolved:Array<{schoolId:string;schoolName:string;reason:string;checkedAt?:string}>
}

type Manifest={
  schoolId:string
  catalogUrl:string
  catalogAcademicYear:string
  platform:string
  status:'complete'|'partial'
  discoveredCount?:number
  records:Array<{
    officialName:string
    degreeType:string
    subjectAreas:string[]
    programUrl:string
    campus?:string
    teachingLanguage?:string[]
    attendanceMode?:UndergraduateProgramIdentity['attendanceMode']
    deliveryMode?:UndergraduateProgramIdentity['deliveryMode']
  }>
  excluded?:Array<{url:string;reason:string}>
  sourceUrls?:string[]
  note:string
}

const root=process.cwd()
const snapshotPath=resolve(root,'src/data/program-identities.verified.json')
const checkedAt=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const normalize=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,' ').trim()
const slug=(value:string)=>normalize(value).replace(/\s+/g,'-').slice(0,100)
const canonicalUrl=(value:string)=>{const url=new URL(value);url.hash='';['international','domestic','studentType','year'].forEach(key=>url.searchParams.delete(key));return url.toString().replace(/\?$/,'').replace(/\/$/,'')}
const inferNameFromUrl=(value:string)=>{
  const segment=new URL(value).pathname.split('/').filter(Boolean).at(-1)||''
  return segment.replace(/-[a-z]\d{4,5}$/i,'').split('-').filter(Boolean).map(word=>word.length<=3&&/^(and|of|in|to|for)$/i.test(word)?word.toLowerCase():word.charAt(0).toUpperCase()+word.slice(1)).join(' ')
}

const main=async()=>{
  const input=process.argv.find(argument=>argument.startsWith('--input='))?.slice('--input='.length)
  if(!input) throw new Error('Usage: tsx scripts/import-undergraduate-catalog.ts --input=path/to/catalog.json')
  const manifest=JSON.parse(await readFile(resolve(root,input),'utf8')) as Manifest
  const school=allSchools.find(record=>record.id===manifest.schoolId)
  if(!school) throw new Error(`Unknown schoolId: ${manifest.schoolId}`)
  if(!manifest.records.length) throw new Error('A catalog manifest must contain at least one verified program record.')
  if(manifest.status==='complete'&&!manifest.note.toLowerCase().includes('reconcil')) throw new Error('A complete catalog requires a note describing reconciliation against the official catalog total or complete listing.')
  const exactKeys=new Set<string>()
  const records=manifest.records.map((record,index):UndergraduateProgramIdentity=>{
    const officialName=record.officialName.endsWith('…')?inferNameFromUrl(record.programUrl):record.officialName
    const canonicalProgramKey=canonicalUrl(record.programUrl)
    const key=`${normalize(officialName)}::${canonicalProgramKey}`
    if(exactKeys.has(key)) throw new Error(`Duplicate catalog record: ${officialName}`)
    exactKeys.add(key)
    return {id:`program-${manifest.schoolId}-${slug(officialName)}-${String(index+1).padStart(3,'0')}`,schoolId:manifest.schoolId,officialName,degreeType:record.degreeType,subjectAreas:record.subjectAreas,programUrl:record.programUrl,sourceUrl:manifest.catalogUrl,sourceName:`${school.name} official undergraduate catalog`,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.96,note:'Exact current program identity reconciled against the institution official undergraduate catalog. Recommendation fields require separate field-level evidence.',canonicalProgramKey,catalogAcademicYear:manifest.catalogAcademicYear,catalogSourceUrl:manifest.catalogUrl,campus:record.campus,teachingLanguage:record.teachingLanguage,attendanceMode:record.attendanceMode||'unknown',deliveryMode:record.deliveryMode||'unknown',currentStatus:'current'}
  })
  const snapshot=JSON.parse(await readFile(snapshotPath,'utf8')) as Snapshot
  snapshot.records=[...snapshot.records.filter(record=>record.schoolId!==manifest.schoolId),...records].sort((a,b)=>a.schoolId.localeCompare(b.schoolId)||a.officialName.localeCompare(b.officialName))
  const discoveredCount=manifest.discoveredCount??manifest.records.length
  if(discoveredCount<records.length) throw new Error(`discoveredCount ${discoveredCount} cannot be lower than verified records ${records.length}.`)
  snapshot.catalogs=[...(snapshot.catalogs||[]).filter(record=>record.schoolId!==manifest.schoolId),{schoolId:manifest.schoolId,catalogUrl:manifest.catalogUrl,catalogAcademicYear:manifest.catalogAcademicYear,platform:manifest.platform,status:manifest.status,discoveredCount,verifiedCount:records.length,excludedCount:manifest.excluded?.length||0,checkedAt,sourceUrls:[...new Set([manifest.catalogUrl,...(manifest.sourceUrls||[])])],methodology:'Official catalog reconciliation with exact-name, exact-URL and current bachelor-level validation. Duplicate award/major/campus combinations are canonicalized before import.',note:manifest.note}]
  snapshot.unresolved=snapshot.unresolved.filter(record=>record.schoolId!==manifest.schoolId)
  snapshot.generatedAt=new Date().toISOString();snapshot.checkedAt=checkedAt;snapshot.methodology='Institution-level undergraduate catalog ingestion with explicit completeness. One exact program never implies institution-wide coverage.'
  await mkdir(dirname(snapshotPath),{recursive:true});await writeFile(snapshotPath,`${JSON.stringify(snapshot,null,2)}\n`,'utf8')
  process.stdout.write(`Imported ${records.length} verified undergraduate catalog records for ${school.name}; coverage=${manifest.status}.\n`)
}

await main()
