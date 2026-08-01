import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { InstitutionRankingEvidence } from '../../src/types'

type ImportRecord=Omit<InstitutionRankingEvidence,'id'|'publisher'|'rankingName'|'dimension'>
type Manifest={publisher:'QS';rankingName:string;dimension:'overall';targetYears:number[];records:ImportRecord[]}
const root=process.cwd(),schoolId='catalog-japan-27'
const manifestPath=resolve(root,'docs/qs-world-rankings-2023-2027.verified.json')
const sourceUrl='https://www.topuniversities.com/universities/doshisha-university'
const checkedAt=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const bands:Record<number,string>={2027:'1401+',2026:'1201-1400',2025:'1201-1400',2024:'1001-1200',2023:'1001-1200'}
const publicationDates:Record<number,string>={2027:'2026-06-18',2026:'2025-06-19',2025:'2024-06-04',2024:'2023-06-27',2023:'2022-06-08'}

const manifest=JSON.parse(await readFile(manifestPath,'utf8')) as Manifest
const records:ImportRecord[]=Object.entries(bands).map(([year,band])=>({
  schoolId,editionYear:Number(year),publicationDate:publicationDates[Number(year)],rankType:'band',band,
  sourceUrl,sourceName:`Doshisha University QS publisher profile — QS World University Rankings ${year}`,
  sourceInstitutionName:'Doshisha University',sourceInstitutionUrl:sourceUrl,sourceEntityId:sourceUrl,
  matchMethod:'publisher-entity-exact',matchConfidence:1,checkedAt,accessMethod:'direct-publisher-page',confidence:.995,
  note:'Edition year and published band were read from the QS publisher profile’s rendered World University Rankings history data. The profile exposes the exact sequence as 2023 1001-1200, 2024 1001-1200, 2025 1201-1400, 2026 1201-1400 and 2027 1401+. No numeric point rank is invented from a band and no adjacent edition is substituted.',
}))
manifest.records=[...manifest.records.filter(record=>record.schoolId!==schoolId),...records].sort((a,b)=>a.schoolId.localeCompare(b.schoolId)||b.editionYear-a.editionYear)
await writeFile(manifestPath,`${JSON.stringify(manifest,null,2)}\n`,'utf8')
process.stdout.write(`Doshisha QS history: ${records.length}/5 exact publisher-profile editions written.\n`)
