import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'
import { importCostReconciliation } from '../lib/cost-reconciliation'

type Snapshot={records:UndergraduateProgramIdentity[];catalogs?:Array<{schoolId:string;status:string;verifiedCount:number}>}
const root=process.cwd(),schoolId='catalog-japan-28',schoolName='Musashino Art University',expectedCount=13
const checkedAt=currentHongKongDate(),sourceUrl='https://www.musabi.ac.jp/admission/tuition/fee/'
const hash=(value:string)=>createHash('sha1').update(value).digest('hex').slice(0,12)

const highFacility=new Set(['日本画学科','油絵学科［油絵専攻］','油絵学科［グラフィックアーツ専攻］','デザイン情報学科'])
const highestFacility=new Set(['彫刻学科','工芸工業デザイン学科'])
const facilityPerSemester=(name:string)=>highFacility.has(name)?212500:highestFacility.has(name)?220000:205000

const main=async()=>{
  const snapshot=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as Snapshot
  const identities=snapshot.records.filter(record=>record.schoolId===schoolId)
  const catalog=snapshot.catalogs?.find(record=>record.schoolId===schoolId)
  if(!catalog||catalog.status!=='complete'||catalog.verifiedCount!==expectedCount||identities.length!==expectedCount)throw new Error(`${schoolName}: complete ${expectedCount}-programme catalog required.`)
  const known=new Set([...highFacility,...highestFacility,'視覚伝達デザイン学科','空間演出デザイン学科','建築学科','基礎デザイン学科','芸術文化学科','クリエイティブイノベーション学科','映像学科'])
  const unknown=identities.filter(identity=>!known.has(identity.officialName))
  if(unknown.length)throw new Error(`${schoolName}: unmapped fee identities: ${unknown.map(item=>item.officialName).join(', ')}`)
  const records:ProgramCostEvidence[]=identities.map(identity=>{
    const semesterFacility=facilityPerSemester(identity.officialName)
    const baseAnnual=1270000+40000+semesterFacility*2
    const internationalAnnual=baseAnnual+363000
    const firstYearInternational=internationalAnnual+260000
    return {id:`cost-musabi-${hash(identity.canonicalProgramKey||identity.programUrl)}`,schoolId,officialName:identity.officialName,programUrl:identity.programUrl,canonicalProgramKey:identity.canonicalProgramKey||identity.programUrl,audience:'international',status:'verified-fixed',currency:'JPY',min:internationalAnnual,max:internationalAnnual,academicYear:'2027 entry',period:'year',standardStudyLoad:'One full academic year for an international undergraduate holding Student residence status',feeBasis:`Recurring annual amount for an international undergraduate holding Student residence status: tuition JPY 1,270,000 + maintenance JPY 40,000 + exact department facility/equipment fee JPY ${(semesterFacility*2).toLocaleString()} + mandatory international learning-environment fee JPY 363,000 = JPY ${internationalAnnual.toLocaleString()}. The corresponding recurring university-charge base before the residence-status surcharge is JPY ${baseAnnual.toLocaleString()}. First-year total including the one-time JPY 260,000 admission fee is JPY ${firstYearInternational.toLocaleString()}. The separately published expected JPY 4,660 student insurance at entry and expected JPY 30,000 alumni fee at graduation are not included.`,rawStatement:`2027年度入学者: 授業料 各学期635,000円; 維持費 各学期20,000円; 施設・設備費 各学期${semesterFacility.toLocaleString()}円; 入学金260,000円（入学時のみ）; 在留資格「留学」の外国人留学生は外国人留学生学修環境整備費 各学期181,500円。`,sourceUrl,sourceName:'Musashino Art University official 2027 undergraduate fees page',checkedAt,accessMethod:'direct-official-page',confidence:.995,nextReviewAt:'2027-07-01',note:'The exact department fee band is mapped by official Japanese department identity. The monetary field is scoped to international students holding Student residence status and includes the published mandatory international learning-environment fee; it does not generalize that surcharge to every non-Japanese residence status.'}
  })
  await importCostReconciliation({schoolId,records,unresolved:[],catalogProgramCount:identities.length,excludedCount:0,checkedAt,methodology:'Mapped the official 2027 tuition, maintenance and three department-specific facility/equipment bands to all 13 exact catalog identities. For the international planning audience, the stored annual amount also includes the separately published mandatory learning-environment fee for students holding Student residence status. One-time admission, insurance and graduation fees remain separately disclosed.',note:'13/13 exact undergraduate identities have a verified recurring annual amount for the stated international residence-status audience; no institution average or inferred department band is used.'},resolve(root,'src/data/program-cost-evidence.verified.json'))
  process.stdout.write(`${schoolName}: ${records.length}/${identities.length} exact international annual fees complete; 0 unresolved.\n`)
}
await main()
