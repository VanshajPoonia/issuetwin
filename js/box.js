// The closed box. This page only runs inside a sandboxed frame, so it has no origin, storage or cookies.
'use strict'
const inside = async () => {
  const post = postMessage.bind(self)
  const show = x => { try { return typeof x === 'string' ? x : x instanceof Error ? `${x.name}: ${x.message}` : typeof x === 'function' ? 'a function' : JSON.stringify(x) ?? String(x) } catch { return String(x) } }
  const reply = r => post({ box: 1, ...r })
  onmessage = async ({ data: j }) => {
    onmessage = null
    const names = ['m', '__all', 'require'], line = j.kind === 'line'
    try { new Function(j.name, ''); if (j.name && !names.includes(j.name)) names.push(j.name) } catch {}
    const make = body => new Function(...names, body)
    const wrapped = line ? `return (async () => (\n${j.code}\n))()` : `return (async () => {\n${j.code}\n})()`
    try { make(wrapped) } catch (e) { return reply({ phase: 'typo', msg: show(e) }) }
    let ns
    try { ns = await import(j.url) } catch (e) { return reply({ phase: 'load', msg: show(e).slice(0, 300) }) }
    const d = ns.default, all = new Proxy({}, { get: (_, k) => k in ns ? ns[k] : d?.[k], has: (_, k) => k in ns || (d != null && k in Object(d)) })
    const m = typeof d === 'function' ? d : all, out = []
    const need = s => { if (s === j.pkg) return m; throw Error(`${s} is another package`) }
    const args = names.map(n => n === '__all' ? all : n === 'require' ? need : m)
    const put = s => { if (out.length < 200) out.push(String(s).slice(0, 2000)) }
    if (!line) for (const k of ['log', 'info', 'warn', 'error', 'debug']) console[k] = (...a) => put(a.map(show).join(' '))
    reply({ phase: 'loaded' })
    try {
      let v
      if (line) v = await make(wrapped)(...args)
      else {
        let plain
        // Direct eval gives the last value for free. Code with a top level await cannot use it.
        try { make(`return () => {\n${j.code}\n}`); plain = true } catch { plain = false }
        v = plain ? await new Function(...names, '__code', 'return eval(__code)')(...args, j.code) : await make(wrapped)(...args)
        if (v !== undefined) put(show(v))
      }
      reply({ phase: 'done', value: line ? v === true ? 'true' : v === false ? 'false' : show(v).slice(0, 200) : null, answer: line && typeof v === 'boolean' ? v : null, out: out.join('\n').slice(0, 4000) })
    } catch (e) {
      const stack = String(e?.stack ?? ''), a = stack.search(/https:\/\/cdn\.jsdelivr\.net/), b = stack.search(/blob:|<anonymous>:\d|> Function|> eval/)
      reply({ phase: 'threw', msg: show(e).slice(0, 500), from: a >= 0 && (b < 0 || a < b) ? 'package' : 'line', out: out.join('\n').slice(0, 4000) })
    }
  }
}
const src = URL.createObjectURL(new Blob([`(${inside})()`], { type: 'text/javascript' }))
// Pasted code can post anything, so the frame builds every reply from known fields.
const text = (x, most) => typeof x === 'string' ? x.slice(0, most) : ''
const clean = (r, id) => ({ id, phase: r.phase, msg: text(r.msg, 500), out: text(r.out, 4000), value: text(r.value, 200), answer: typeof r.answer === 'boolean' ? r.answer : null, from: r.from === 'package' ? 'package' : 'line', cut: r.cut === true })
if (self.origin === 'null' && parent !== self) onmessage = e => {
  if (e.source !== parent || e.data !== 'open' || !e.ports[0]) return
  onmessage = null
  const port = e.ports[0]
  port.onmessage = ({ data: j }) => {
    const w = new Worker(src)
    let t = setTimeout(() => end({ phase: 'slowLoad' }), j.loadMs ?? 20000), loaded = false, over = false
    const end = r => { if (over) return; over = true; clearTimeout(t); w.terminate(); port.postMessage(clean(r, j.id)) }
    // One order only: loaded once, then one last reply. The clock is never started again.
    w.onmessage = ({ data: r }) => {
      if (r?.box !== 1) return
      if (!loaded && r.phase === 'loaded') {
        loaded = true
        clearTimeout(t)
        t = setTimeout(() => end({ phase: 'slow' }), j.runMs ?? 2000)
      } else if ((loaded ? ['done', 'threw'] : ['typo', 'load']).includes(r.phase)) end(r)
    }
    w.onerror = x => { if (!loaded) end({ phase: 'load', msg: x.message || 'The worker stopped' }) }
    w.postMessage(j)
  }
  port.postMessage({ ready: true })
}
