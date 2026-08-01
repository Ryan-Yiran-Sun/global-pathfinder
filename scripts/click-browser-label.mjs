const label=process.argv.slice(2).join(' ')
const targets=await fetch('http://127.0.0.1:9333/json/list').then(r=>r.json())
const target=targets.find(item=>item.url==='http://127.0.0.1:5173/')
const ws=new WebSocket(target.webSocketDebuggerUrl);let id=0;const pending=new Map()
ws.onmessage=e=>{const m=JSON.parse(e.data);const done=pending.get(m.id);if(done){pending.delete(m.id);done(m)}}
await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject})
const send=(method,params={})=>new Promise(resolve=>{const i=++id;pending.set(i,resolve);ws.send(JSON.stringify({id:i,method,params}))})
const result=await send('Runtime.evaluate',{expression:`(()=>{const label=${JSON.stringify(label)};const el=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()===label);if(!el)return null;el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,dpr:devicePixelRatio,screenX:window.screenX,screenY:window.screenY,outerHeight:window.outerHeight,innerHeight:window.innerHeight}})()`,returnByValue:true})
console.log(JSON.stringify(result.result.result.value));ws.close()
