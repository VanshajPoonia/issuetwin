// Runs one piece of code on a list of releases inside the closed box. Each run owns its frame.
import { judge, output } from './judge.js'
import { REASON } from './words.js'

const WAIT = { network: 1000, busy: 5000 }
const lanes = () => matchMedia('(pointer: coarse)').matches || navigator.deviceMemory <= 4 ? 3 : 8
const camel = pkg => pkg.replace(/^@[^/]*\//, '').replace(/[^\w$]+([\w$])?/g, (_, c) => c?.toUpperCase() ?? '')
const releaseUrl = (pkg, v) => `https://cdn.jsdelivr.net/npm/${pkg}@${v}/+esm`

// Why did a release not load? The box cannot tell, so the page asks jsDelivr once.
async function probe(url, signal) {
  try {
    const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]) })
    if (response.status === 429 || response.status === 503) return 'busy'
    if (response.status === 404) return 'missing'
    if (response.status === 500) return (await response.text()).startsWith('Failed to bundle') ? 'noBrowser' : 'busy'
    response.body?.cancel()
    return response.status === 200 ? 'noBrowser' : 'busy'
  } catch {
    return 'network'
  }
}

function result(kind, reply, cause, want) {
  const why = cause === 'missing' ? REASON.missing : cause === 'noBrowser' && reply.phase === 'load' ? REASON.noBrowser : null
  if (why) return { state: 'none', why, out: null }
  if (kind === 'line') return judge(reply, want)
  const out = output(reply)
  return out === null ? { ...judge(reply, 'true'), out } : { state: 'ran', why: '', out, cut: reply.cut, hash: reply.hash, unseen: reply.unseen }
}

export function startRun({ pkg, rows, kind, code, want, onRow, onCount }) {
  const queue = rows.flatMap((r, i) => r.state === 'wait' ? [i] : []).reverse()
  const stopper = new AbortController(), pending = new Map()
  let done = rows.length - queue.length, over = false, paused = null, ready = false, sent = 0, frame, port, boxTimer, settle
  const finished = new Promise(resolve => { settle = resolve })

  function finish(end, why = null, msg = null) {
    if (over) return
    over = true
    clearTimeout(boxTimer)
    stopper.abort()
    port?.close()
    frame?.remove()
    settle({ end, why, msg })
  }

  const ask = i => new Promise(resolve => {
    const id = ++sent
    pending.set(id, resolve)
    port.postMessage({ id, pkg, name: camel(pkg), kind, code, url: releaseUrl(pkg, rows[i].v) })
  })

  async function one(i) {
    for (let tries = 0; ; tries++) {
      const reply = await ask(i)
      if (over) return
      if (reply.phase === 'typo') return finish('typo', null, reply.msg)
      let cause = null
      if (reply.phase === 'load' && /Failed to bundle/.test(reply.msg)) cause = 'noBrowser'
      else if (reply.phase === 'load' || reply.phase === 'slowLoad') cause = await probe(releaseUrl(pkg, rows[i].v), stopper.signal)
      if (over) return
      if (cause in WAIT) {
        if (paused || tries) { paused ??= cause; return }
        await new Promise(resolve => setTimeout(resolve, WAIT[cause]))
        if (over || paused) return
        continue
      }
      onRow(i, result(kind, reply, cause, want))
      onCount(++done, rows.length)
      return
    }
  }

  async function work() {
    const lane = async () => { while (!over && !paused && queue.length) await one(queue.shift()) }
    await Promise.all(Array.from({ length: Math.min(lanes(), queue.length) }, lane))
    finish(paused || done < rows.length ? 'paused' : 'done', paused)
  }

  onCount(done, rows.length)
  if (!queue.length) finish('done')
  else {
    frame = document.createElement('iframe')
    frame.setAttribute('sandbox', 'allow-scripts')
    frame.src = 'box.html'
    frame.hidden = true
    frame.title = 'Closed box'
    frame.onload = () => {
      if (over) return
      const channel = new MessageChannel()
      port = channel.port1
      port.onmessage = ({ data }) => {
        if (!data.ready) return pending.get(data.id)?.(data)
        if (ready) return
        ready = true
        clearTimeout(boxTimer)
        work()
      }
      frame.contentWindow.postMessage('open', '*', [channel.port2])
    }
    boxTimer = setTimeout(() => finish('paused', 'noBox'), 20000)
    document.body.append(frame)
  }
  return { finished, stop: () => finish('stopped') }
}
