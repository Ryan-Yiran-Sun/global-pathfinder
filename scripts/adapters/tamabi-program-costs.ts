import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importCostReconciliation } from '../lib/cost-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
const root=process.cwd(),schoolId='catalog-japan-29',schoolName='Tama Art University',expectedCount=15
const checkedAt=currentHongKongDate(),sourceUrl='https://www.tamabi.ac.jp/admissions/fees/undergraduate/'
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)

const studioFee=(name:string)=>name.includes('芸術学科')?32000:name.includes('日本画')||name.includes('工芸学科')?48000:name.includes('彫刻学科')?63000:38000
const materialsDeposit=(name:string)=>{
  if(name.includes('日本画'))return 89000
  if(name.includes('油画'))return 15000
  if(name.includes('版画'))return 61500
  if(name.includes('彫刻学科'))return 89000
  if(name.includes('工芸学科'))return 40000
  if(name.includes('プロダクトデザイン'))return 60000
  if(name.includes('テキスタイルデザイン'))return 50000
  if(name.includes('建築・環境デザイン'))return 40000
  if(name.includes('芸術学科'))return 18000
  if(name.includes('統合デザイン'))return 30000
  if(name.includes('演劇舞踊コース')||name.includes('劇場美術デザインコース'))return 50000
  return 0
}

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId)
  const catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error(`${schoolName}: complete ${expectedCount}-programme catalog required.`)
  const records:ProgramCostEvidence[]=identities.map(identity=>{
    const practice=studioFee(identity.officialName),deposit=materialsDeposit(identity.officialName)
    const annual=1247000+350000+50000+practice
    const firstYear=annual+230000
    return {id:`cost-tamabi-${hash(identity.canonicalProgramKey||identity.programUrl)}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,audience:'both',status:'verified-fixed',currency:'JPY',min:annual,max:annual,academicYear:'2026',period:'year',standardStudyLoad:'One full academic year in the Faculty of Art and Design',feeBasis:`Recurring annual university charges: tuition JPY 1,247,000 + facility fee JPY 350,000 + maintenance fee JPY 50,000 + exact department/practice fee JPY ${practice.toLocaleString()}. First-year billed total including the one-time JPY 230,000 admission fee: JPY ${firstYear.toLocaleString()}.${deposit?` A separate department-specific private-materials deposit of JPY ${deposit.toLocaleString()} is published and is not included in the tuition amount.`:' No department-specific private-materials deposit is published for this identity.'}`,rawStatement:`2026年度: 授業料 1,247,000円; 施設費 350,000円; 維持費 50,000円; 実習費 ${practice.toLocaleString()}円; 入学金 230,000円（入学時のみ）.${deposit?` 私用材料等一括購入預り金 ${deposit.toLocaleString()}円.`:''}`,sourceUrl,sourceName:'Tama Art University official Faculty of Art and Design tuition page',checkedAt,accessMethod:'direct-official-page',confidence:.995,nextReviewAt:'2027-04-01',note:'The exact department/practice-fee rule and any published private-materials deposit are mapped to this exact catalog identity. The annual monetary field excludes the one-time admission fee and excludes the separate refundable/consumable materials deposit so recurring tuition remains comparable across institutions.'}
  })
  await importCostReconciliation({schoolId,records,unresolved:[],catalogProgramCount:identities.length,excludedCount:0,checkedAt,methodology:'Mapped the official 2026 Faculty of Art and Design tuition components to all 15 exact catalog identities, applying the published department-specific practice fee and private-materials deposit rules by exact Japanese department/specialisation name. No institution average or unlisted materials charge is substituted.',note:'15/15 exact undergraduate identities have a verified recurring annual amount; one-time admission fee and every published department-specific materials deposit remain visible in the fee basis.'},resolve(root,'src/data/program-cost-evidence.verified.json'))
  process.stdout.write(`${schoolName}: ${records.length}/${identities.length} exact recurring annual fees complete; 0 unresolved.\n`)
}
await main()
