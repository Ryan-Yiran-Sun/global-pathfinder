const targets=await fetch('http://127.0.0.1:9333/json/list').then(r=>r.json())
const target=targets.find(item=>item.url==='http://127.0.0.1:5173/')
if(!target)throw new Error('PathFinder tab not found')
const ws=new WebSocket(target.webSocketDebuggerUrl);let id=0;const pending=new Map();const events=[]
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}else if(['Runtime.exceptionThrown','Runtime.consoleAPICalled','Log.entryAdded'].includes(m.method))events.push(m)}
await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject})
const send=(method,params={})=>new Promise(resolve=>{const i=++id;pending.set(i,resolve);ws.send(JSON.stringify({id:i,method,params}))})
await send('Runtime.enable');await send('Log.enable')
const click=await send('Runtime.evaluate',{expression:`(()=>{const labels=['生成策略报告','重试生成报告'];const b=[...document.querySelectorAll('button')].find(x=>labels.includes(x.innerText.trim()));if(!b)return {clicked:false,buttons:[...document.querySelectorAll('button')].map(x=>x.innerText.trim()).filter(Boolean).slice(-20)};b.click();return {clicked:true,label:b.innerText.trim()}})()`,returnByValue:true})
await new Promise(r=>setTimeout(r,12000))
console.log(JSON.stringify({click:click.result?.result?.value,events,tail:await send('Runtime.evaluate',{expression:'document.body.innerText.slice(-1800)',returnByValue:true})},null,2))
ws.close()
