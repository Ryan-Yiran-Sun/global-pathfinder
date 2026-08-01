import { ArrowUpRight, ChevronRight, Globe2, MapPin, ShieldCheck, TrendingUp } from 'lucide-react'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { InstitutionRankingEvidence, Locale } from '../../types'
import { rankingCoverageForSchool, rankingHistorySeriesForSchool, rankingsForSchool } from '../../data/rankings'
import { evidenceVersion, loadSchoolEvidence, subscribeEvidence } from '../../data/evidenceStore'
import { isNumericRanking, rankingLineSegments, rankingTimeline, rankingYearProgress, resolveRankingPublisher } from './rankingChartModel'

const local=(locale:Locale,cn:string,tw:string,en:string)=>locale==='zh-CN'?cn:locale==='zh-TW'?tw:en
const publishers:InstitutionRankingEvidence['publisher'][]=['QS','THE','US News Global']
const publisherShort=(publisher:InstitutionRankingEvidence['publisher'])=>publisher==='US News Global'?'U.S. News':publisher
const rankingName=(publisher:InstitutionRankingEvidence['publisher'])=>publisher==='THE'?'Times Higher Education World University Rankings':publisher==='US News Global'?'U.S. News Best Global Universities':'QS World University Rankings'
const rankText=(record:InstitutionRankingEvidence,locale:Locale)=>record.rankType==='band'?record.band||local(locale,'区间','區間','Band'):record.rankType==='not-ranked'?local(locale,'未入榜','未入榜','Not ranked'):record.rankType==='not-published'?local(locale,'未发布','未發佈','Not published'):record.rank?`${record.rankType==='tied'?'=':''}${record.rank}`:local(locale,'无精确名次','無精確名次','No exact rank')

export function RankingHistoryChart({schoolId,schoolName,locale,compact=false}:{schoolId:string;schoolName:string;locale:Locale;compact?:boolean}){
  useSyncExternalStore(subscribeEvidence,evidenceVersion,evidenceVersion)
  useEffect(()=>{void loadSchoolEvidence(schoolId)},[schoolId])
  const available=useMemo(()=>new Set(rankingsForSchool(schoolId).filter(record=>record.dimension==='overall').map(record=>record.publisher)),[schoolId])
  const coverage=useMemo(()=>rankingCoverageForSchool(schoolId),[schoolId])
  const first=publishers.find(publisher=>available.has(publisher))||publishers[0]
  const [publisherChoice,setPublisherChoice]=useState<{schoolId:string;publisher:InstitutionRankingEvidence['publisher']}>({schoolId,publisher:first})
  const [selected,setSelected]=useState<InstitutionRankingEvidence|null>(null)

  const activePublisher=resolveRankingPublisher(publisherChoice,schoolId,first)
  const series=rankingHistorySeriesForSchool(schoolId,activePublisher,'overall')
  const publisherCoverage=coverage.find(item=>item.publisher===activePublisher&&item.rankingName===rankingName(activePublisher))
  const timeline=rankingTimeline(series,publisherCoverage?.targetYears)
  const numeric=series.filter(isNumericRanking)
  const selectedRecord=selected?.schoolId===schoolId&&selected.publisher===activePublisher?selected:null

  const width=760
  const height=compact?230:300
  const left=58
  const right=24
  const top=34
  const bottom=52
  const chartWidth=width-left-right
  const chartHeight=height-top-bottom
  const maxRank=Math.max(...numeric.map(item=>item.rank||1),10)
  const minRank=Math.min(...numeric.map(item=>item.rank||1),1)
  const spread=Math.max(maxRank-minRank,8)
  const domainMin=Math.max(1,minRank-Math.ceil(spread*.16))
  const domainMax=maxRank+Math.ceil(spread*.18)
  const xForEdition=(editionYear:number)=>left+rankingYearProgress(editionYear,timeline)*chartWidth
  const points=numeric.map(record=>({record,x:xForEdition(record.editionYear),y:top+((record.rank!-domainMin)/Math.max(domainMax-domainMin,1))*chartHeight}))
  const pointById=new Map(points.map(point=>[point.record.id,point]))
  const lineSegments=rankingLineSegments(series,timeline).map(segment=>segment.flatMap(record=>{
    const point=pointById.get(record.id)
    return point?[point]:[]
  })).filter(segment=>segment.length)
  const pointColor=activePublisher==='QS'?'#355b4b':activePublisher==='THE'?'#9a7e31':'#47758a'
  const grid=[0,.25,.5,.75,1].map(progress=>({y:top+chartHeight*progress,rank:Math.round(domainMin+(domainMax-domainMin)*progress)}))
  const statusLabel=(item:InstitutionRankingEvidence['publisher'])=>{
    const evidence=coverage.find(record=>record.publisher===item)
    if(evidence?.status==='complete')return local(locale,'五年完整','五年完整','5-year complete')
    if(evidence?.verifiedYears.length)return local(locale,`${evidence.verifiedYears.length}/${evidence.targetYears.length} 版已核验`,`${evidence.verifiedYears.length}/${evidence.targetYears.length} 版已核驗`,`${evidence.verifiedYears.length}/${evidence.targetYears.length} verified`)
    return local(locale,'该校暂无记录','該校暫無記錄','No school record')
  }

  return <section className={`ranking-history ${compact?'ranking-history-compact':''}`} aria-label={local(locale,`${schoolName} 权威榜单历史`,`${schoolName} 權威榜單歷史`,`${schoolName} publisher ranking history`)}>
    <header className="ranking-history-head">
      <div><span><TrendingUp size={14}/>{local(locale,'权威榜单趋势','權威榜單趨勢','Publisher ranking trend')}</span><h3>{local(locale,'世界排名历史','世界排名歷史','World ranking history')}</h3><p>{local(locale,'各榜单独立展示，不混合计算；排名数字越小，图中位置越高。','各榜單獨立展示，不混合計算；排名數字越小，圖中位置越高。','Publishers remain separate; a smaller rank is plotted higher.')}</p></div>
      <div className="ranking-tabs" role="tablist" aria-label={local(locale,'选择榜单','選擇榜單','Choose ranking publisher')}>{publishers.map(item=><button key={item} role="tab" aria-selected={activePublisher===item} className={activePublisher===item?'active':''} onClick={()=>{setPublisherChoice({schoolId,publisher:item});setSelected(null)}}><span>{publisherShort(item)}</span><small>{statusLabel(item)}</small></button>)}</div>
    </header>
    {numeric.length?<>
      <div className="ranking-chart-wrap"><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${publisherShort(activePublisher)} ${timeline.map(year=>{const record=series.find(item=>item.editionYear===year);return `${year}: ${record?rankText(record,locale):local(locale,'无记录','無記錄','No record')}`}).join(', ')}`}>
        {grid.map(item=><g key={item.y}><line className="ranking-grid" x1={left} x2={width-right} y1={item.y} y2={item.y}/><text className="ranking-axis-label" x={left-12} y={item.y+4} textAnchor="end">#{item.rank}</text></g>)}
        {lineSegments.map((segment,index)=><path
          key={`${activePublisher}-${index}`}
          className="ranking-line"
          d={segment.map((point,pointIndex)=>`${pointIndex?'L':'M'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ')}
          fill="none"
          stroke={pointColor}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="1"
          vectorEffect="non-scaling-stroke"
        />)}
        {timeline.map(year=><text key={`year-${year}`} className="ranking-year" x={xForEdition(year)} y={height-20} textAnchor="middle">{year}</text>)}
        {points.map(point=><g
            key={point.record.id}
            className="ranking-point"
            role="button"
            tabIndex={0}
            opacity="1"
            aria-label={`${point.record.editionYear}, ${rankText(point.record,locale)}`}
            onClick={()=>setSelected(point.record)}
            onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();setSelected(point.record)}}}
          ><circle className="ranking-point-hit" cx={point.x} cy={point.y} r="17" fill="transparent"/><circle className="ranking-point-ring" cx={point.x} cy={point.y} r="6" fill="var(--surface-solid)" stroke={pointColor} strokeWidth="2.5" opacity="1"/><circle className="ranking-point-core" cx={point.x} cy={point.y} r="2.75" fill={pointColor} opacity="1"/><text className="ranking-value" x={point.x} y={point.y-14} textAnchor="middle">{rankText(point.record,locale)}</text></g>)}
      </svg></div>
      {publisherCoverage?.status==='partial'&&<div className="ranking-empty"><ShieldCheck size={18}/><div><strong>{local(locale,`该校已核验 ${publisherCoverage.verifiedYears.length}/${publisherCoverage.targetYears.length} 个发布版本`,`該校已核驗 ${publisherCoverage.verifiedYears.length}/${publisherCoverage.targetYears.length} 個發佈版本`,`${publisherCoverage.verifiedYears.length}/${publisherCoverage.targetYears.length} editions verified for this institution`)}</strong><p>{local(locale,'这是该院校的历史证据覆盖状态，不代表数据库只有这一榜单。当前名次不会复制到缺失年份。','這是該院校的歷史證據覆蓋狀態，不代表資料庫只有這一榜單。目前名次不會複製到缺失年份。','This is institution-specific historical coverage, not a missing publisher database. Current ranks are never copied into missing editions.')}</p></div></div>}
    </>:<div className="ranking-empty"><Globe2 size={20}/><div><strong>{publisherShort(activePublisher)} · {local(locale,series.length?'该院校暂无精确名次可绘制':'该院校暂无可展示记录',series.length?'該院校暫無精確名次可繪製':'該院校暫無可展示記錄',series.length?'No exact ranks available to plot':'No displayable record for this institution')}</strong><p>{local(locale,series.length?'当前记录为排名区间、未入榜或未发布状态，不能伪造为折线点。可通过下方年份记录查看原始状态。':'当前已核验的发布版本中没有该院校记录；未知名次不会参与推荐加分，也不会用其他年份或榜单替代。',series.length?'目前記錄為排名區間、未入榜或未發佈狀態，不能偽造成折線點。可透過下方年份記錄查看原始狀態。':'目前已核驗的發佈版本中沒有該院校記錄；未知名次不會參與推薦加分，也不會用其他年份或榜單替代。',series.length?'The available records are bands, not-ranked or not-published states and cannot be fabricated as line points. The edition records below retain those exact states.':'No institution record appears in the verified publisher editions. Unknown ranks receive no recommendation uplift and are never replaced with another year or publisher.')}</p></div></div>}
    {timeline.length?<div className="ranking-year-cards">{timeline.map(year=>{const record=series.find(item=>item.editionYear===year);return record?<button key={record.id} onClick={()=>setSelected(record)} className={selectedRecord?.id===record.id?'active':''}><span>{record.editionYear}</span><strong>{local(locale,'世界','世界','World')} {rankText(record,locale)}</strong><small>{record.countryRank?`${local(locale,'当地','當地','Local')} #${record.countryRank}`:local(locale,'该版未提供当地名次','該版未提供當地名次','No local rank in this record')}</small><ChevronRight size={13}/></button>:<div key={year} className="ranking-year-missing"><span>{year}</span><strong>{local(locale,'暂无记录','暫無記錄','No record')}</strong><small>{local(locale,'不以其他年份替代','不以其他年份替代','Not imputed from another edition')}</small></div>})}</div>:null}
    {selectedRecord&&<div className="ranking-source-panel"><div className="ranking-source-title"><div><span>{publisherShort(selectedRecord.publisher)} · {selectedRecord.rankingName}</span><strong>{selectedRecord.editionYear} · {local(locale,'世界排名','世界排名','World rank')} {rankText(selectedRecord,locale)}</strong></div><a href={selectedRecord.sourceUrl} target="_blank" rel="noreferrer">{local(locale,'查看榜单原始来源','查看榜單原始來源','Open publisher source')}<ArrowUpRight size={13}/></a></div><div className="ranking-source-grid"><p><Globe2 size={13}/><span>{local(locale,'世界排名','世界排名','World rank')}</span><b>{rankText(selectedRecord,locale)}</b></p><p><MapPin size={13}/><span>{local(locale,'当地排名','當地排名','Local rank')}</span><b>{selectedRecord.countryRank?`#${selectedRecord.countryRank}`:local(locale,'该记录未发布','該記錄未發佈','Not published in this record')}</b></p><p><ShieldCheck size={13}/><span>{local(locale,'实体匹配','實體匹配','Entity match')}</span><b>{Math.round(selectedRecord.matchConfidence*100)}%</b></p><p><ShieldCheck size={13}/><span>{local(locale,'核验日期','核驗日期','Checked')}</span><b>{selectedRecord.checkedAt}</b></p></div><p>{selectedRecord.note}</p><a className="ranking-institution-link" href={selectedRecord.sourceInstitutionUrl} target="_blank" rel="noreferrer">{selectedRecord.sourceInstitutionName}<ArrowUpRight size={12}/></a></div>}
  </section>
}
