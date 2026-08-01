const targets = await fetch('http://127.0.0.1:9333/json/list').then(response => response.json())
const target = targets.find(item => item.url === 'http://127.0.0.1:5173/')
if (!target) throw new Error('PathFinder tab not found')
const socket = new WebSocket(target.webSocketDebuggerUrl)
let id = 0
const pending = new Map()
socket.onmessage = event => { const message=JSON.parse(event.data); const done=pending.get(message.id); if(done){pending.delete(message.id);done(message)} }
await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject})
const evaluate = expression => new Promise(resolve=>{const messageId=++id;pending.set(messageId,resolve);socket.send(JSON.stringify({id:messageId,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}))})
const state = async()=>JSON.parse((await evaluate(`JSON.stringify({text:document.body.innerText.slice(-4500),buttons:[...document.querySelectorAll('button')].map(b=>b.innerText.trim()).filter(Boolean),textarea:document.querySelector('textarea')?.placeholder||''})`)).result.result.value)
import { execFileSync } from 'node:child_process'
const click = async label => {
  const position=await evaluate(`(()=>{const label=${JSON.stringify(label)};const b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()===label||x.getAttribute('aria-label')===label);if(!b)return null;b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()`)
  const point=position.result.result.value
  if(point)try{execFileSync('/private/tmp/pathfinder-move',[String(956+point.x),String(150+point.y)])}catch{}
  const result=await evaluate(`(()=>{const label=${JSON.stringify(label)};const b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()===label||x.getAttribute('aria-label')===label);if(!b)return false;b.click();return true})()`)
  return result.result.result.value===true
}
const enter = async value => {
  const result=await evaluate(`(()=>{const el=document.querySelector('textarea,input[placeholder*="回答"]');if(!el)return false;const setter=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set;setter.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return true})()`)
  if(result.result.result.value!==true)return false
  await new Promise(r=>setTimeout(r,120))
  return click('发送')
}
const choose = async labels => {
  const current=await state()
  for(const label of labels) if(current.buttons.includes(label)){ await click(label); await new Promise(r=>setTimeout(r,220)) }
  const after=await state()
  if(labels.length>1 && after.buttons.includes('确认选择')) await click('确认选择')
}
const handlers = [
  [/目前就读哪个年级/,()=>choose(['9 年级 / 初三'])],
  [/课程体系是什么/,()=>choose(['IB'])],
  [/哪一年开始本科/,()=>choose(['2030'])],
  [/IB 总分或预测分/,()=>choose(['40–45'])],
  [/成绩走势/,()=>choose(['稳定在较高水平'])],
  [/哪些学科最能代表/,()=>choose(['数学','物理','经济 / 商科','生物 / 化学'])],
  [/课程组合中.*较高难度/,()=>choose(['高阶数学 / 微积分','高阶物理 / 化学 / 生物','经济 / 商科课程','研究型写作课程'])],
  [/关键先修学科/,()=>choose(['关键学科都很强'])],
  [/最近一个学期 3–6 门/,()=>enter('九年级校内成绩（正式）：数学 92，物理 90，英语 88，生物 91，经济 89；目前尚未开始 DP，暂无 HL/SL 预测分。')],
  [/成绩信息有多可靠/,()=>choose(['已有正式成绩单 / 官方成绩'])],
  [/可以核对的学术证据/,()=>choose(['最近 2–3 学期成绩单','分科报告或阶段考试','教师评语或学术评估'])],
  [/老师如何评价/,()=>enter('数学和科学老师认为我定量推理、纪律性和团队协作较强；课堂参与稳定。需要提升长篇分析写作、主动提问和把赛艇经历转化为独立研究问题的能力。')],
  [/升学指导或班主任/,()=>enter('升学指导认为目前学术位置较强，但九年级尚不宜过早锁定专业；建议用未来两年验证体育科学、商业与心理学方向，并持续记录赛艇训练和比赛成果。')],
  [/英语准备目前/,()=>choose(['IELTS 6.5 / 同等'])],
  [/英语四项中/,()=>choose(['学术写作'])],
  [/哪些标准化考试/,()=>choose(['SAT'])],
  [/标化考试.*计划|SAT.*准备/,()=>enter('计划在 11 年级前完成首次 SAT，目标 1450+；目前九年级先以校内成绩、阅读写作和数学基础为主。')],
  [/标化考试目前到哪一步|标准化考试目前/,()=>choose(['准备中但尚未报名'])],
  [/下一学年你准备进入/,()=>choose(['IB'])],
  [/实际允许你选择哪些课程/,()=>choose(['IB 数学 AA HL','IB 物理 HL','IB 生物 HL','IB 经济 HL','IB 心理学 HL','IB 语言 A HL'])],
  [/针对这些候选课/,()=>enter('数学 92，老师支持未来选择 AA HL；物理 90、生物 91，均达到学校 HL 建议门槛；经济 89；心理学尚未正式修读。学校最终只允许选择 3 门 HL。')],
  [/课程挑战与稳定高分/,()=>choose(['保留关键高阶课，其余保证稳定'])],
  [/每周能稳定投入多少时间/,()=>choose(['每周 6 小时以上'])],
  [/校内或本地哪些资源|现实中能稳定使用哪些资源/,()=>choose(['校内老师 / 升学指导','社区、公益机构或企业伙伴','稳定的社团 / 竞赛团队'])],
  [/最能代表你的优势或投入|课堂之外.*经历/,()=>choose(['体育 / 长期特长','竞赛成果','领导力 / 社区影响'])],
  [/活动.*真实证据|正式名称.*活动|成绩与活动/,()=>enter('香港国际学校赛艇校队，持续 2 年，每周训练 5–6 次、约 8–10 小时；参加香港本地青少年赛艇赛事，曾在校际四人艇项目进入决赛。担任艇员并协助新队员训练记录；保留参赛名单、教练评语、训练日志和成绩证明。')],
  [/活动证据链还缺/,()=>choose(['教练 / 指导老师证明','可量化结果','过程记录','个人反思'])],
  [/年度总预算/,()=>choose(['¥400,000–¥600,000'])],
  [/家庭计划通过哪些方式/,()=>choose(['家庭现有资金','奖学金 / 助学金'])],
  [/奖学金在这份计划/,()=>choose(['有更好，但不是硬约束'])],
  [/主要居住在哪个地区/,()=>choose(['东亚'])],
  [/身份.*更接近|国籍或地区身份/,()=>choose(['中国香港居民'])],
  [/年度预算有多大弹性/,()=>choose(['最多可上浮约 10%'])],
  [/预算口径具体包含/,()=>choose(['学费、住宿、生活费与保险'])],
  [/奖学金/,()=>choose(['有则更好，但不是必要条件'])],
  [/本科毕业后/,()=>choose(['在就读地积累工作经验'])],
  [/最重要的取舍|如果必须取舍/,()=>choose(['专业适配','院校声誉','就业与实习'])],
  [/更强的学校品牌/,()=>choose(['需要组合内分别承担不同角色'])],
  [/专业方向.*状态/,()=>choose(['正在探索'])],
  [/哪些问题或领域/,()=>choose(['生命科学 / 健康','商业 / 经济 / 金融','社会 / 政策 / 心理'])],
  [/确认.*专业方向|候选方向/,()=>choose(['Sport / Exercise Science','Sports Management','Psychology','Business / Economics'])],
  [/职业场景/,()=>choose(['医疗健康 / 生命科学','金融 / 咨询 / 商业分析','研究 / 学术'])],
  [/专业选择中有哪些硬约束/,()=>choose(['没有明确硬约束'])],
  [/哪一种投入方式/,()=>choose(['希望把两者结合'])],
  [/哪些能力是你愿意长期训练/,()=>choose(['数学与定量分析','长篇写作与阅读','表达与展示','团队协作'])],
  [/什么样的学习方式/,()=>choose(['项目制与动手实践','小班讨论与导师互动','跨学科与灵活选课'])],
  [/哪些学习环境/,()=>choose(['持续高压竞争','几乎只靠高权重考试'])],
  [/怎样的环境里/,()=>choose(['国际化大都市','大学城 / 紧密校园','文化多样性','完整校园体验'])],
  [/哪些国家或地区值得/,()=>choose(['美国','英国','日本'])],
  [/最主要是因为什么/,()=>choose(['学术与专业质量','学校品牌与认可度','实习与就业机会','文化与生活体验'])],
  [/明确不考虑/,()=>choose(['没有明确排除'])],
  [/地理与生活上/,()=>choose(['治安与出行安全是硬约束','需要较成熟的国际生支持'])],
  [/学校层面/,()=>choose(['研究资源强','职业服务与校友网络','完整校园体验','专业转换与跨学科弹性'])],
  [/已经明确想申请/,()=>enter('美国：Brown University、University of Michigan；英国：Loughborough University、University of Bath；日本：Waseda University、Keio University。用于比较，不视为必然推荐。')],
  [/申请组合更接近/,()=>choose(['平衡冲刺与确定性'])],
  [/备选方式/,()=>choose(['间隔年提升','预科'])],
  [/申请准备目前/,()=>choose(['在积累活动 / 项目'])],
  [/已经有了可使用的成果/,()=>choose(['完整成绩单 / 预测分','清晰活动清单','已有作品集 / 项目证据'])],
  [/最担心哪些决策风险/,()=>choose(['选错专业','申请结果不确定','实际成本超预算','信息过时或不可靠'])],
]
for(let step=0;step<90;step++){
  await new Promise(r=>setTimeout(r,180))
  const current=await state()
  if(current.buttons.includes('生成策略报告')){await click('生成策略报告');console.log('GENERATE_CLICKED');break}
  if(current.buttons.includes('查看完整报告')){console.log('REPORT_READY');break}
  const recent=current.text.slice(-1800)
  const handler=handlers.find(([pattern])=>pattern.test(recent))
  if(!handler){console.log('UNHANDLED\n'+current.text.slice(-1200));break}
  await handler[1]()
  await new Promise(r=>setTimeout(r,420))
}
socket.close()
