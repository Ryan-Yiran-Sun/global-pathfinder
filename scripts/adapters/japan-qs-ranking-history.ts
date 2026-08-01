import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { InstitutionRankingEvidence } from '../../src/types'

type ImportRecord=Omit<InstitutionRankingEvidence,'id'|'publisher'|'rankingName'|'dimension'>
type Manifest={publisher:'QS';rankingName:string;dimension:'overall';targetYears:number[];records:ImportRecord[]}
const root=process.cwd(),manifestPath=resolve(root,'docs/qs-world-rankings-2023-2027.verified.json'),checkedAt='2026-07-31'
const publicationDates:Record<number,string>={2027:'2026-06-18',2026:'2025-06-19',2025:'2024-06-04',2024:'2023-06-27',2023:'2022-06-08'}
const institutions=[
  {schoolId:'catalog-japan-3',name:'Tohoku University',url:'https://www.topuniversities.com/universities/tohoku-university',ranks:{2023:79,2024:113,2025:107,2026:109,2027:102} as Record<number,number>,ties:new Set<number>()},
  {schoolId:'catalog-japan-5',name:'Kyushu University',url:'https://www.topuniversities.com/universities/kyushu-university',ranks:{2023:135,2024:164,2025:167,2026:170,2027:171} as Record<number,number>,ties:new Set([2024,2025,2026])},
]
const manifest=JSON.parse(await readFile(manifestPath,'utf8')) as Manifest
const schoolIds=new Set(institutions.map(item=>item.schoolId))
const records:ImportRecord[]=institutions.flatMap(institution=>Object.entries(institution.ranks).map(([yearText,rank])=>{const year=Number(yearText);return {schoolId:institution.schoolId,editionYear:year,publicationDate:publicationDates[year],rankType:institution.ties.has(year)?'tied':'exact',rank,sourceUrl:institution.url,sourceName:`${institution.name} QS publisher profile — QS World University Rankings ${year}`,sourceInstitutionName:institution.name,sourceInstitutionUrl:institution.url,sourceEntityId:institution.url,matchMethod:'publisher-entity-exact',matchConfidence:1,checkedAt,accessMethod:'direct-publisher-page',confidence:.995,note:`Edition ${year} rank was read from the QS publisher profile rendered World University Rankings history data. Tied markers are preserved exactly where the publisher displays “=”. No adjacent edition or other ranking publisher is substituted.`}}))
manifest.records=[...manifest.records.filter(record=>!schoolIds.has(record.schoolId)),...records].sort((a,b)=>a.schoolId.localeCompare(b.schoolId)||b.editionYear-a.editionYear)
await writeFile(manifestPath,`${JSON.stringify(manifest,null,2)}\n`,'utf8')
process.stdout.write(`Japan QS history batch: ${records.length}/10 publisher-profile editions written.\n`)
