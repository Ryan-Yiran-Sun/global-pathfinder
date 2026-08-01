const expression = process.argv.slice(2).join(' ')
if (!expression) throw new Error('Expression required')
const targets = await fetch('http://127.0.0.1:9333/json/list').then(response => response.json())
const target = targets.find(item => item.url === 'http://127.0.0.1:5173/' || /\/dist\/index\.html$/.test(decodeURI(item.url)))
if (!target) throw new Error('PathFinder tab not found')
const socket = new WebSocket(target.webSocketDebuggerUrl)
let id = 0
const pending = new Map()
socket.onmessage = event => {
  const message = JSON.parse(event.data)
  const resolver = pending.get(message.id)
  if (resolver) { pending.delete(message.id); resolver(message) }
}
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
const messageId = ++id
const result = await new Promise(resolve => {
  pending.set(messageId, resolve)
  socket.send(JSON.stringify({id: messageId, method: 'Runtime.evaluate', params: {expression, awaitPromise: true, returnByValue: true}}))
})
console.log(JSON.stringify(result.result?.result?.value ?? result.result?.result?.description ?? result.error ?? null))
socket.close()
