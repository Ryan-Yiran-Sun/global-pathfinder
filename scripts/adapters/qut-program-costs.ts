import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramCostCoverage, ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'

type IdentitySnapshot={records:UndergraduateProgramIdentity[];catalogs?:ProgramCatalogCoverage[]}
type CostSnapshot={generatedAt:string;checkedAt:string;methodology:string;records:ProgramCostEvidence[];coverage:ProgramCostCoverage[];unresolved:Array<{schoolId:string;programUrl:string;reason:string;checkedAt:string}>}

const root=process.cwd()
const schoolId='qut'
const identityPath=resolve(root,'src/data/program-identities.verified.json')
const costPath=resolve(root,'src/data/program-cost-evidence.verified.json')
const evidenceDirectory=resolve(root,'docs/fee-evidence/qut')
const manualEvidencePath=resolve(root,'docs/fee-evidence/qut-browser-verified.json')
const checkedAt=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const canonical=(value:string)=>{const url=new URL(value);if(url.hostname==='www.qut.edu.au')url.protocol='https:';url.hash='';url.search='';return url.toString().replace(/\/$/,'')}
const sourceForInternational=(value:string)=>`${canonical(value)}?international`
const slug=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,90)
const pageTitle=(page:string)=>page.match(/^Title:\s*(.+)$/mi)?.[1]?.trim()||''
const pageUrl=(page:string)=>page.match(/^URL Source:\s*(https?:\/\/www\.qut\.edu\.au\/courses\/\S+)$/mi)?.[1]?.trim()
const feeLines=(page:string)=>[...page.matchAll(/^(20\d{2}):\s*\$([\d,]+)\s+per year full-time(?:\s*\(([^)]+)\))?/gmi)].map(match=>({academicYear:match[1],amount:Number(match[2].replace(/,/g,'')),load:match[3],raw:match[0].trim()}))
const internationalFee=(page:string)=>feeLines(page).filter(record=>!/^.*CSP\s/mi.test(record.raw)).sort((a,b)=>Number(b.academicYear)-Number(a.academicYear))[0]
const hasDomesticAudienceCollision=(page:string)=>/20\d{2}:\s*CSP\s*\$[\d,]+/i.test(page)||/20\d{2}:\s*Fee available from October/i.test(page)
const currentInternationalFeePlaceholder=(page:string)=>page.match(/^(?:International(?: student)? fees?[^\n]*:?[ \t]*)?(20\d{2}):\s*(?:International(?: student)? fees?[^\n]*?)?(?:Fee information is not yet available|Fee available from October)\s*$/mi)?.[0]?.trim()
const feesSection=(page:string)=>[...page.matchAll(/^## Fees\s*$([\s\S]*?)(?=^## |(?![\s\S]))/gmi)].map(match=>match[1].trim()).sort((a,b)=>b.length-a.length)[0]||''
const fetchOfficialRender=async(programUrl:string)=>{
  const sourceUrl=sourceForInternational(programUrl)
  const response=await fetch(`https://r.jina.ai/${sourceUrl}`,{headers:{'User-Agent':'GlobalPathFinderFeeMaintainer/1.0'},signal:AbortSignal.timeout(45_000)})
  if(!response.ok)throw new Error(`HTTP ${response.status}`)
  const page=await response.text()
  if(!page.includes('URL Source:')||!page.match(/\bBachelor\b/i))throw new Error('Official render did not contain a usable bachelor course page.')
  return page
}

const recordFromPage=(identity:UndergraduateProgramIdentity,page:string):ProgramCostEvidence|null=>{
  const fee=internationalFee(page)
  const officialTitle=pageTitle(page)
  if(officialTitle&&!officialTitle.toLowerCase().includes('bachelor'))throw new Error(`${identity.officialName}: page title is not a bachelor program.`)
  if(!fee){
    const placeholder=currentInternationalFeePlaceholder(page)
    const scopedFees=feesSection(page)
    const nonPublication=placeholder||(!scopedFees?'The exact current international course page publishes no Fees section.':hasDomesticAudienceCollision(page)?'The exact current international course page publishes a domestic CSP amount or a future fee placeholder, but no attributable international monetary annual tuition amount.':'')
    if(!nonPublication)return null
    const year=placeholder?.match(/20\d{2}/)?.[0]||identity.catalogAcademicYear||'current edition'
    return {id:`cost-qut-${slug(identity.officialName)}-${createHash('sha1').update(canonical(identity.programUrl)).digest('hex').slice(0,8)}`,schoolId,officialName:identity.officialName,programUrl:canonical(identity.programUrl),canonicalProgramKey:canonical(identity.programUrl).toLowerCase(),audience:'international',status:'official-not-published',academicYear:year,period:'variable',feeBasis:'The exact official course page in its international-student view does not publish an attributable monetary annual tuition amount for the displayed edition.',rawStatement:nonPublication,sourceUrl:sourceForInternational(identity.programUrl),sourceName:'QUT official course page — international student view',checkedAt,accessMethod:'read-only-render-of-official-page',confidence:.96,nextReviewAt:'2026-10-15',note:'This is an evidence-backed non-publication state after the exact page fee panel was scoped by audience. No child major fee, domestic CSP amount, other QUT award, subject-area average or institution average is substituted.'}
  }
  return {id:`cost-qut-${slug(identity.officialName)}-${createHash('sha1').update(canonical(identity.programUrl)).digest('hex').slice(0,8)}`,schoolId,officialName:identity.officialName,programUrl:canonical(identity.programUrl),canonicalProgramKey:canonical(identity.programUrl).toLowerCase(),audience:'international',status:'verified-fixed',currency:'AUD',min:fee.amount,max:fee.amount,academicYear:fee.academicYear,period:'year',standardStudyLoad:fee.load,feeBasis:`International student tuition per full-time academic year${fee.load?` (${fee.load})`:''}.`,rawStatement:fee.raw,sourceUrl:sourceForInternational(identity.programUrl),sourceName:'QUT official course page — international student fee panel',checkedAt,accessMethod:'read-only-render-of-official-page',confidence:.98,nextReviewAt:`${Number(fee.academicYear)-1}-10-15`,note:hasDomesticAudienceCollision(page)?'The official page rendered multiple audience panels. The monetary non-CSP international fee was retained; CSP and domestic “fee available” text were explicitly excluded.':'Exact international annual fee extracted from the official QUT course page.'}
}

const main=async()=>{
  const fromDirectory=resolve(process.argv.find(argument=>argument.startsWith('--from-dir='))?.slice('--from-dir='.length)||'/tmp')
  const fetchUnresolved=process.argv.includes('--fetch-unresolved')
  const retryCached=process.argv.includes('--retry-cached')
  const limit=Math.max(1,Number([...process.argv].reverse().find(argument=>argument.startsWith('--limit='))?.slice('--limit='.length)||12))
  const identitiesSnapshot=JSON.parse(await readFile(identityPath,'utf8')) as IdentitySnapshot
  const costSnapshot=JSON.parse(await readFile(costPath,'utf8')) as CostSnapshot
  const identities=identitiesSnapshot.records.filter(record=>record.schoolId===schoolId)
  const catalog=identitiesSnapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete')throw new Error('QUT catalog must be complete before claiming fee coverage.')
  const identityByUrl=new Map(identities.map(identity=>[canonical(identity.programUrl).toLowerCase(),identity]))
  const merged=new Map(costSnapshot.records.filter(record=>record.schoolId===schoolId&&identityByUrl.has(canonical(record.programUrl).toLowerCase())).map(record=>[canonical(record.programUrl).toLowerCase(),record]))
  const failures=new Map<string,string>()
  let imported=0

  try{
    const manualRecords=JSON.parse(await readFile(manualEvidencePath,'utf8')) as ProgramCostEvidence[]
    for(const record of manualRecords){
      if(record.schoolId!==schoolId)continue
      const identity=identityByUrl.get(canonical(record.programUrl).toLowerCase())
      if(!identity)throw new Error(`Manual QUT fee evidence is not linked to an exact catalog program: ${record.programUrl}`)
      if(record.audience!=='international')throw new Error(`Manual QUT fee evidence must be international: ${record.programUrl}`)
      if(!merged.has(canonical(record.programUrl).toLowerCase()))imported++
      merged.set(canonical(record.programUrl).toLowerCase(),record)
    }
  }catch(error){
    if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error
  }

  const importedPages=new Set<string>()
  for(const directory of [fromDirectory,evidenceDirectory]){
    let filenames:string[]
    try{filenames=await readdir(directory)}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')continue;throw error}
    for(const filename of filenames){
      if(!/\.md$/i.test(filename))continue
      const page=await readFile(resolve(directory,filename),'utf8')
      const url=pageUrl(page)
      if(!url)continue
      const pageKey=canonical(url).toLowerCase()
      if(importedPages.has(pageKey))continue
      importedPages.add(pageKey)
      const identity=identityByUrl.get(pageKey)
      if(!identity)continue
      try{
        const record=recordFromPage(identity,page)
        if(!record){failures.set(canonical(identity.programUrl),'Cached exact official URL contains neither attributable international monetary fee evidence nor an explicit international non-publication statement.');continue}
        if(!merged.has(pageKey))imported++
        merged.set(pageKey,record)
      }catch(error){
        failures.set(canonical(identity.programUrl),`Cached exact URL failed page-identity validation: ${String(error)}`)
      }
    }
  }

  if(fetchUnresolved){
    await mkdir(evidenceDirectory,{recursive:true})
    const pending=identities.filter(identity=>!merged.has(canonical(identity.programUrl).toLowerCase())&&(retryCached||!importedPages.has(canonical(identity.programUrl).toLowerCase()))).slice(0,limit)
    const cursor={value:0}
    const worker=async()=>{while(cursor.value<pending.length){const identity=pending[cursor.value++];try{const page=await fetchOfficialRender(identity.programUrl);await writeFile(resolve(evidenceDirectory,`${slug(identity.officialName)}.md`),page,'utf8');const record=recordFromPage(identity,page);if(!record){failures.set(canonical(identity.programUrl),'Exact official international view was cached, but it contains neither a monetary annual fee nor an explicit current fee placeholder.');continue}merged.set(canonical(identity.programUrl).toLowerCase(),record);failures.delete(canonical(identity.programUrl));imported++;process.stdout.write(`[fee ${merged.size}/${identities.length}] ${identity.officialName}: ${record.status==='official-not-published'?'officially not published':`AUD ${record.min} (${record.academicYear})`}\n`)}catch(error){failures.set(canonical(identity.programUrl),String(error))}}}
    await Promise.all(Array.from({length:4},()=>worker()))
  }

  const records=[...merged.values()].sort((a,b)=>a.officialName.localeCompare(b.officialName))
  const unresolved=identities.filter(identity=>!merged.has(canonical(identity.programUrl).toLowerCase())).map(identity=>({schoolId,programUrl:canonical(identity.programUrl),reason:failures.get(canonical(identity.programUrl))||'Program-level international fee not yet checked.',checkedAt}))
  const coverage:ProgramCostCoverage={schoolId,status:unresolved.length?'partial':'complete',catalogProgramCount:catalog.verifiedCount,evidenceCount:records.length,fixedCount:records.filter(record=>record.status==='verified-fixed').length,rangeCount:records.filter(record=>record.status==='verified-range').length,variableCount:records.filter(record=>record.status==='verified-variable').length,indicativeCount:records.filter(record=>record.status==='verified-indicative').length,notPublishedCount:records.filter(record=>record.status==='official-not-published').length,excludedCount:0,unresolvedCount:unresolved.length,checkedAt,methodology:'Every fee record is joined to one current exact QUT catalog identity. International annual tuition is taken only from the non-CSP audience panel on the exact official course page; domestic CSP and other-audience placeholders are excluded. Retired and alias URLs remain at catalog level and are not counted again in the current-program fee denominator.',note:unresolved.length?`${records.length}/${catalog.verifiedCount} current exact programs have program-level international fee evidence; ${unresolved.length} current programs remain unresolved. The catalog separately retains ${catalog.excludedCount} retired, invalid or alias URLs.`:`All ${catalog.verifiedCount} current exact QUT programs have program-level international fee evidence. The catalog separately retains ${catalog.excludedCount} retired, invalid or alias URLs.`}
  if(coverage.catalogProgramCount!==coverage.evidenceCount+coverage.excludedCount+coverage.unresolvedCount)throw new Error('QUT fee coverage invariant failed.')
  costSnapshot.records=[...costSnapshot.records.filter(record=>record.schoolId!==schoolId),...records].sort((a,b)=>a.schoolId.localeCompare(b.schoolId)||a.officialName.localeCompare(b.officialName))
  costSnapshot.coverage=[...costSnapshot.coverage.filter(record=>record.schoolId!==schoolId),coverage]
  costSnapshot.unresolved=[...costSnapshot.unresolved.filter(record=>record.schoolId!==schoolId),...unresolved]
  costSnapshot.generatedAt=new Date().toISOString();costSnapshot.checkedAt=checkedAt
  await writeFile(costPath,`${JSON.stringify(costSnapshot,null,2)}\n`,'utf8')
  process.stdout.write(`QUT fees ${coverage.status}: ${records.length}/${catalog.verifiedCount} current exact programs; ${catalog.excludedCount} catalog exclusions; imported ${imported}; unresolved ${unresolved.length}; network batch limit ${fetchUnresolved?limit:0}; cached pages are ${retryCached?'eligible for explicit retry':'not refetched'}.\n`)
}

await main()
