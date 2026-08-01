import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'

export type EvidenceParser=(identity:UndergraduateProgramIdentity,html:string)=>ProgramCostEvidence|null
export type EvidenceFailure={schoolId:string;programUrl:string;reason:string;checkedAt:string}

export interface ResumableEvidenceOptions {
  schoolId:string
  evidenceDirectory:string
  identities:UndergraduateProgramIdentity[]
  existing:ProgramCostEvidence[]
  parser:EvidenceParser
  fetchUnresolved:boolean
  limit:number
  concurrency?:number
  checkedAt:string
  fetchPage?:(url:string)=>Promise<string>
  refetchCachedUnparsed?:boolean
  onEvidence?:(record:ProgramCostEvidence,completed:number,total:number)=>void
}

export const canonicalProgramUrl=(value:string)=>{const url=new URL(value);url.hash='';url.search='';return url.toString().replace(/\/$/,'')}
export const evidenceFileName=(identity:UndergraduateProgramIdentity)=>`${identity.officialName.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,90)}-${createHash('sha1').update(canonicalProgramUrl(identity.programUrl)).digest('hex').slice(0,8)}.html`
export const defaultOfficialFetch=async(url:string)=>{const response=await fetch(url,{redirect:'follow',headers:{'User-Agent':'GlobalPathFinderEvidenceMaintainer/1.0 (+educational data maintenance)'},signal:AbortSignal.timeout(35_000)});if(!response.ok)throw new Error(`HTTP ${response.status}`);return response.text()}

export const collectResumableProgramEvidence=async(options:ResumableEvidenceOptions)=>{
  const merged=new Map(options.existing.filter(record=>record.schoolId===options.schoolId).map(record=>[canonicalProgramUrl(record.programUrl).toLowerCase(),record]))
  const cachedPages=new Set<string>()
  const failures=new Map<string,string>();let imported=0
  try{
    for(const filename of await readdir(options.evidenceDirectory)){
      if(!filename.endsWith('.html'))continue
      const html=await readFile(resolve(options.evidenceDirectory,filename),'utf8');const url=html.match(/^<!-- URL: (https:\/\/[^ ]+) -->/m)?.[1]
      if(!url)continue
      const identity=options.identities.find(record=>canonicalProgramUrl(record.programUrl)===canonicalProgramUrl(url));if(!identity)continue
      const record=options.parser(identity,html);const key=canonicalProgramUrl(identity.programUrl).toLowerCase();cachedPages.add(key)
      if(record&&!merged.has(key)){merged.set(key,record);imported+=1}
    }
  }catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error}
  if(options.fetchUnresolved){
    await mkdir(options.evidenceDirectory,{recursive:true});const pending=options.identities.filter(identity=>{const key=canonicalProgramUrl(identity.programUrl).toLowerCase();return !merged.has(key)&&(options.refetchCachedUnparsed||!cachedPages.has(key))}).slice(0,options.limit);const cursor={value:0};const fetchPage=options.fetchPage||defaultOfficialFetch
    const worker=async()=>{while(cursor.value<pending.length){const identity=pending[cursor.value++];try{const html=await fetchPage(identity.programUrl);await writeFile(resolve(options.evidenceDirectory,evidenceFileName(identity)),`<!-- URL: ${canonicalProgramUrl(identity.programUrl)} -->\n${html}`,'utf8');const record=options.parser(identity,html);if(!record){failures.set(canonicalProgramUrl(identity.programUrl),'Official page was cached, but no accepted program evidence or explicit official non-publication state was detected.');continue}merged.set(canonicalProgramUrl(identity.programUrl).toLowerCase(),record);imported+=1;options.onEvidence?.(record,merged.size,options.identities.length)}catch(error){failures.set(canonicalProgramUrl(identity.programUrl),String(error))}}}
    const concurrency=Math.max(1,Math.min(16,options.concurrency||3))
    await Promise.all(Array.from({length:Math.min(concurrency,Math.max(1,pending.length))},()=>worker()))
  }
  const records=[...merged.values()].sort((a,b)=>a.officialName.localeCompare(b.officialName))
  const unresolved:EvidenceFailure[]=options.identities.filter(identity=>!merged.has(canonicalProgramUrl(identity.programUrl).toLowerCase())).map(identity=>{const url=canonicalProgramUrl(identity.programUrl);const key=url.toLowerCase();return {schoolId:options.schoolId,programUrl:url,reason:failures.get(url)|| (cachedPages.has(key)?'Official page is cached locally but the current parser found no accepted evidence; review or improve the parser before any refetch.':'Program-level evidence not yet checked.'),checkedAt:options.checkedAt}})
  return {records,unresolved,imported}
}
