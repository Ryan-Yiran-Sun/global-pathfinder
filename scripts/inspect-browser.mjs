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
const send = (method, params = {}) => new Promise(resolve => {
  const messageId = ++id
  pending.set(messageId, resolve)
  socket.send(JSON.stringify({ id: messageId, method, params }))
})
const expression = `JSON.stringify({
  text: document.body.innerText.slice(-7000),
  buttons: [...document.querySelectorAll('button')].map((button, index) => ({index, text: button.innerText.trim(), disabled: button.disabled})).filter(item => item.text),
  inputs: [...document.querySelectorAll('input,textarea')].map((input, index) => ({index, placeholder: input.placeholder, value: input.value}))
})`
const result = await send('Runtime.evaluate', { expression, returnByValue: true })
console.log(result.result.result.value)
socket.close()
