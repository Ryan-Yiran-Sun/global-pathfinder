const targets=await fetch('http://127.0.0.1:9333/json/list').then(r=>r.json())
const target=targets.find(x=>x.url==='http://127.0.0.1:5173/');if(!target)throw new Error('tab not found')
const ws=new WebSocket(target.webSocketDebuggerUrl);let id=0;const pending=new Map()
ws.onmessage=e=>{const m=JSON.parse(e.data);const done=pending.get(m.id);if(done){pending.delete(m.id);done(m)}}
await new Promise((ok,no)=>{ws.onopen=ok;ws.onerror=no})
const evalJs=expression=>new Promise(ok=>{const i=++id;pending.set(i,ok);ws.send(JSON.stringify({id:i,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}))})
const state=async()=>JSON.parse((await evalJs(`JSON.stringify({tail:document.body.innerText.slice(-1800),buttons:[...document.querySelectorAll('button')].map(b=>b.innerText.trim()).filter(Boolean)})`)).result.result.value)
const click=async label=>(await evalJs(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()===${JSON.stringify(label)});if(!b)return false;b.click();return true})()`)).result.result.value
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const enter=async value=>{await evalJs(`(()=>{const e=document.querySelector('textarea');if(!e)return false;Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);await wait(80);await click('发送')}
const choose=async labels=>{for(const label of labels){await click(label);await wait(100)}const s=await state();if(s.buttons.includes('确认选择'))await click('确认选择')}
const handlers=[
  [/目前就读哪个年级/,()=>choose(['9 年级 / 初三'])],[/课程体系.*是什么/,()=>choose(['IB'])],[/哪一年开始本科/,()=>choose(['2030'])],
  [/IB 总分或预测分/,()=>enter('目前九年级，尚未进入 IB DP，暂无 IB 预测总分；近期校内平均约 89–92。')],[/成绩走势/,()=>choose(['稳定在较高水平'])],
  [/哪些学科最能代表/,()=>choose(['数学','生物 / 化学','人文 / 社会科学'])],[/课程组合中.*较高难度/,()=>choose(['高阶数学 / 微积分','高阶物理 / 化学 / 生物','研究型写作课程'])],[/关键先修学科/,()=>choose(['关键学科都很强'])],
  [/最近一个学期 3–6 门/,()=>enter('九年级最近学期正式校内成绩：生物 93，化学 91，数学 90，英语 88，中文 89。尚未进入 DP，不是 HL/SL 预测分。')],[/成绩信息有多可靠/,()=>choose(['已有正式成绩单 / 官方成绩'])],[/可以核对的学术证据/,()=>choose(['最近 2–3 学期成绩单','分科报告或阶段考试','教师评语或学术评估'])],
  [/老师如何评价/,()=>enter('生物与化学老师认为我概念理解快、实验操作细致、团队协作稳定；需要继续提升长篇学术写作和主动提问。')],[/升学指导或班主任/,()=>enter('升学指导认为当前成绩较强，但九年级尚不能确定牙医适配；建议未来两年通过生物化学课程、医疗观察与服务项目验证。')],
  [/英语准备目前/,()=>choose(['IELTS 7.0+ / 同等'])],[/英语四项中/,()=>choose(['学术写作'])],[/哪些标准化考试/,()=>choose(['SAT'])],[/SAT.*准备|标化考试.*计划/,()=>enter('美国方向计划在 11 年级前完成首次 SAT；现在不做虚假分数假设。')],[/标准化考试目前|标化考试.*到哪一步/,()=>choose(['准备中但尚未报名'])],
  [/下一学年你准备进入/,()=>choose(['IB'])],[/实际允许你选择哪些课程/,()=>choose(['IB 数学 AA HL','IB 生物 HL','IB 化学 HL','IB 语言 A HL'])],[/针对这些候选课/,()=>enter('生物 93、化学 91、数学 90；任课老师支持挑战生物 HL 和化学 HL。学校最终允许 3 门 HL，需核对数学 AA HL 负荷。')],[/课程挑战与稳定高分/,()=>choose(['保留关键高阶课，其余保证稳定'])],[/每周能稳定投入多少时间/,()=>choose(['每周约 3–5 小时'])],[/现实中可以获得哪些支持/,()=>choose(['校内老师 / 升学指导','社区、公益机构或企业伙伴','稳定的社团 / 竞赛团队'])],
  [/最能代表你的优势或投入|课堂之外.*经历/,()=>choose(['体育 / 长期特长','竞赛成果','领导力 / 社区影响'])],[/活动.*真实证据|正式名称.*活动|成绩与活动/,()=>enter('香港国际学校赛艇校队持续 2 年，每周约 6 小时，参加校际赛事并进入四人艇决赛；击剑训练持续 3 年，每周约 4 小时，参加香港青少年地区赛。可提供教练评语、训练日志与比赛记录。')],[/活动证据链还缺/,()=>choose(['教练 / 指导老师证明','可量化结果','过程记录','个人反思'])],
  [/年度总预算/,()=>enter('CNY 800,000 每年，包含学费、住宿、生活费和保险。')],[/家庭计划通过哪些方式/,()=>choose(['家庭现有资金'])],[/奖学金在这份计划/,()=>choose(['有更好，但不是硬约束'])],[/主要居住在哪个地区/,()=>choose(['东亚'])],[/身份.*更接近|国籍或地区身份/,()=>choose(['中国香港居民'])],[/年度预算有多大弹性/,()=>choose(['最多可上浮约 10%'])],[/预算口径具体包含/,()=>choose(['学费、住宿、生活费与保险'])],
  [/本科毕业后/,()=>choose(['在就读地积累工作经验'])],[/最重要的取舍|如果必须取舍/,()=>choose(['专业适配','院校声誉','就业与实习'])],[/更强的学校品牌/,()=>choose(['优先专业与培养质量'])],
  [/专业方向.*状态/,()=>choose(['已有明确目标'])],[/哪些问题或领域/,()=>choose(['生命科学 / 健康'])],[/职业场景/,()=>choose(['医疗健康 / 生命科学'])],[/哪些方向值得保留|结合你的兴趣/,()=>enter('Dentistry / Dental Surgery / 牙医，优先可直接导向牙医执业资格的本科路径；美国需单独考虑本科 pre-dental 后申请 DDS/DMD 的路径。')],[/专业选择中有哪些硬约束/,()=>choose(['需要清晰职业认证路径'])],[/哪一种投入方式/,()=>choose(['与人、组织或社会议题打交道'])],[/哪些能力是你愿意长期训练/,()=>choose(['实验与精细操作','长篇写作与阅读','表达与展示','团队协作'])],[/什么样的学习方式/,()=>choose(['项目制与动手实践','小班讨论与导师互动'])],[/哪些学习环境/,()=>choose(['几乎只靠高权重考试'])],
  [/怎样的环境里/,()=>choose(['国际化大都市','大学城 / 紧密校园','文化多样性'])],[/哪些国家或地区值得/,()=>choose(['美国','英国','中国香港','日本'])],[/最主要是因为什么/,()=>choose(['学术与专业质量','学校品牌与认可度','实习与就业机会'])],[/明确不考虑/,()=>choose(['加拿大','澳大利亚','新加坡','欧洲大陆'])],[/地理与生活上/,()=>choose(['治安与出行安全是硬约束','需要较成熟的国际生支持'])],[/学校层面/,()=>choose(['研究资源强','小班与导师接触','职业服务与校友网络'])],[/已经明确想申请/,()=>enter('暂时没有指定学校；请按牙医执业路径、专业适配、学术门槛与预算客观比较。')],[/申请组合更接近/,()=>choose(['平衡冲刺与确定性'])],[/备选方式/,()=>choose(['间隔年提升'])],[/申请准备目前/,()=>choose(['刚开始了解'])],[/已经有了可使用的成果/,()=>choose(['完整成绩单 / 预测分','清晰活动清单'])],[/最担心哪些决策风险/,()=>choose(['申请结果不确定','实际成本超预算','选错专业','信息过时或不可靠'])],
]
for(let step=0;step<100;step++){await wait(180);const s=await state();if(s.buttons.includes('生成策略报告')){console.log('READY');break}const h=handlers.find(([p])=>p.test(s.tail));if(!h){console.log('UNHANDLED\n'+s.tail.slice(-900));break}await h[1]();await wait(280)}
ws.close()
