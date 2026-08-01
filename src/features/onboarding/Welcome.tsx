import { ArrowRight, Check, ChevronRight, FileText, Globe2, LockKeyhole, Route, School, Target } from 'lucide-react'
import type { Locale } from '../../types'
import { localeName, text } from '../../i18n'
import { Button } from '../../components/ui'

const local=(locale:Locale,cn:string,tw:string,en:string)=>locale==='en'?en:locale==='zh-TW'?tw:cn

export function Welcome({ locale, setLocale, onStart, onContinue, onSample, hasSession, onPrivacy }:{locale:Locale;setLocale:(v:Locale)=>void;onStart:()=>void;onContinue:()=>void;onSample:()=>void;hasSession:boolean;onPrivacy:()=>void}) {
  const stages=[
    local(locale,'学术与语言基线','學術與語言基準','Academic baseline'),
    local(locale,'专业与培养方式','專業與培養方式','Subject and learning fit'),
    local(locale,'国家组合与申请风险','國家組合與申請風險','Country portfolio and risk'),
  ]
  return <main className="welcome-page">
    <nav className="welcome-nav">
      <div className="welcome-wordmark"><span><Globe2 size={15}/></span><strong>Global PathFinder</strong><small>AGENT</small></div>
      <div className="welcome-nav-actions"><button onClick={onPrivacy} className="welcome-privacy"><LockKeyhole size={13}/>{text(locale,'privacy')}</button><div className="welcome-language" aria-label={text(locale,'language')}>{(['zh-CN','zh-TW','en'] as Locale[]).map(v=><button key={v} className={locale===v?'active':''} onClick={()=>setLocale(v)}>{localeName[v]}</button>)}</div></div>
    </nav>

    <section className="welcome-stage">
      <div className="welcome-ambient" aria-hidden="true"><span/><span/><span/></div>
      <div className="welcome-intro">
        <p className="welcome-edition">GLOBAL APPLICATION PLANNING</p>
        <h1>Global<br/>PathFinder</h1>
        <p className="welcome-role">{local(locale,'学生多国联申智能升学规划师','學生多國聯申智能升學規劃師','Multi-country university planning for students')}</p>
        <p className="welcome-promise">{text(locale,'tagline')}</p>
        <p className="welcome-description">{local(locale,'从学生真实背景出发，厘清专业、国家与院校选择，形成一份有证据、有取舍、可以执行的申请策略。','從學生真實背景出發，釐清專業、國家與院校選擇，形成一份有證據、有取捨、可以執行的申請策略。','Start with the student’s real context, resolve subject, destination and university choices, and turn them into an evidence-led application strategy.')}</p>
        <div className="welcome-primary-actions"><Button onClick={onStart} className="welcome-start">{text(locale,'start')}<ArrowRight size={17}/></Button>{hasSession&&<Button variant="secondary" onClick={onContinue} className="welcome-continue">{text(locale,'continue')}<ChevronRight size={15}/></Button>}</div>
        <button className="welcome-sample" onClick={onSample}><FileText size={14}/>{text(locale,'sample')}<ChevronRight size={13}/></button>
      </div>

      <div className="welcome-dossier" aria-label={local(locale,'规划案预览','規劃案預覽','Planning dossier preview')}>
        <div className="dossier-topline"><span>{local(locale,'规划案结构','規劃案結構','Planning dossier')}</span><small>GP / 01</small></div>
        <div className="dossier-heading"><p>{local(locale,'从画像到申请决策','從畫像到申請決策','From profile to application decisions')}</p><strong>{local(locale,'先形成判断，\n再给出名单。','先形成判斷，\n再給出名單。','Judgment first.\nShortlist second.')}</strong></div>
        <div className="dossier-route">{stages.map((stage,index)=><div key={stage}><span>{String(index+1).padStart(2,'0')}</span><p>{stage}</p><Check size={13}/></div>)}</div>
        <div className="dossier-decision"><div className="dossier-decision-label"><Target size={14}/><span>{local(locale,'报告回答的核心问题','報告回答的核心問題','The report answers')}</span></div><p>{local(locale,'哪些专业与院校真正适合？哪些是冲刺、核心与稳健选择？未来一年最该先做什么？','哪些專業與院校真正適合？哪些是衝刺、核心與穩健選擇？未來一年最該先做什麼？','Which programs genuinely fit? What belongs in reach, core and safer tiers? What matters most over the next year?')}</p></div>
        <div className="dossier-output"><div><Route size={15}/><span>{local(locale,'国家组合','國家組合','Country portfolio')}</span></div><div><School size={15}/><span>{local(locale,'具体专业','具體專業','Exact programs')}</span></div><div><FileText size={15}/><span>{local(locale,'行动路线','行動路線','Action plan')}</span></div></div>
        <div className="dossier-footer"><span>{local(locale,'本地保存','本地保存','Stored locally')}</span><span>{local(locale,'来源可追溯','來源可追溯','Traceable sources')}</span><span>{local(locale,'无密钥可用','無密鑰可用','Works without keys')}</span></div>
      </div>
    </section>

    <footer className="welcome-footer"><p>{local(locale,'面向国际课程学生与家庭的专业规划工具','面向國際課程學生與家庭的專業規劃工具','A professional planning workspace for international-curriculum students and families')}</p><span>{text(locale,'localOnly')}</span></footer>
  </main>
}
