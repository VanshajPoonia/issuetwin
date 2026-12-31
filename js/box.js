// The closed box. This page only runs inside a sandboxed frame, so it has no origin, storage or cookies.
'use strict'
const inside = async () => {
  const post = postMessage.bind(self)
  const reply = r => post({ box: 1, ...r })
  const BIG = 1e6, FLOOD = Symbol('flood')
  let flooded = false
  // Said at once, so pasted code cannot hide it.
  const flood = () => {
    if (!flooded) reply({ phase: 'flood' })
    flooded = true
    throw FLOOD
  }
  const quote = s => {
    const body = JSON.stringify(s).slice(1, -1).replace(/\\"/g, '"'), q = !body.includes("'") ? "'" : !body.includes('"') ? '"' : '`'
    return q + (q === '`' ? body.replace(/`/g, '\\`') : body) + q
  }
  const nameOf = x => {
    const proto = Object.getPrototypeOf(x)
    if (proto === null) return null
    const made = Object.getOwnPropertyDescriptor(proto, 'constructor')?.value
    return typeof made === 'function' ? Object.getOwnPropertyDescriptor(made, 'name')?.value ?? '' : ''
  }
  // One value as text. Getters are not called. deep says something was left out below max levels.
  const render = (x, max) => {
    const open = new Set()
    let left = BIG, deep = false
    const say = s => (left -= s.length) < 0 ? flood() : s
    const key = k => typeof k === 'symbol' ? `[${String(k)}]` : /^[A-Za-z_$][\w$]*$/.test(k) ? k : quote(k)
    const walk = (x, level) => {
      if (typeof x === 'string') return say(quote(x))
      if (typeof x === 'function') return say('a function')
      if (typeof x !== 'object' || x === null) return say(Object.is(x, -0) ? '-0' : typeof x === 'bigint' ? `${x}n` : String(x))
      if (open.has(x)) return say('[circular]')
      try {
        if (x instanceof Error) return say(`${x.name}: ${x.message}`)
        if (x instanceof Date) return say(Number.isNaN(Date.prototype.getTime.call(x)) ? 'Invalid Date' : `Date ${Date.prototype.toISOString.call(x)}`)
        if (x instanceof RegExp) return say(RegExp.prototype.toString.call(x))
        for (const Box of [Number, String, Boolean]) if (x instanceof Box) return `[${Box.name}: ${walk(Box.prototype.valueOf.call(x), level)}]`
        if (level > max) {
          deep = true
          return say('[deeper]')
        }
        open.add(x)
        const out = object(x, level)
        open.delete(x)
        return out
      } catch (e) {
        if (e === FLOOD) throw e
        return say('[unreadable]')
      }
    }
    const object = (x, level) => {
      const name = nameOf(x), inner = v => walk(v, level + 1), parts = []
      const field = k => {
        const d = Object.getOwnPropertyDescriptor(x, k)
        return !d ? say('empty') : d.get || d.set ? say(d.get && d.set ? '[getter/setter]' : d.get ? '[getter]' : '[setter]') : inner(d.value)
      }
      if (x instanceof Map) {
        Map.prototype.forEach.call(x, (v, k) => parts.push(`${inner(k)} => ${inner(v)}`))
        return say(`${name}(${parts.length}) {${parts.join(', ')}}`)
      }
      if (x instanceof Set) {
        Set.prototype.forEach.call(x, v => parts.push(inner(v)))
        return say(`${name}(${parts.length}) {${parts.join(', ')}}`)
      }
      if (x instanceof ArrayBuffer || ArrayBuffer.isView(x)) {
        const items = x instanceof ArrayBuffer ? new Uint8Array(x) : x instanceof DataView ? new Uint8Array(x.buffer, x.byteOffset, x.byteLength) : x
        for (let i = 0; i < items.length; i++) parts.push(say(Object.is(items[i], -0) ? '-0' : String(items[i])))
        return say(`${name}(${items.length}) [${parts.join(', ')}]`)
      }
      const list = Array.isArray(x)
      if (list) for (let i = 0; i < x.length; i++) parts.push(field(i))
      for (const k of Reflect.ownKeys(x)) {
        if (list && typeof k === 'string' && /^(?:length|0|[1-9]\d*)$/.test(k)) continue
        if (Object.getOwnPropertyDescriptor(x, k)?.enumerable) parts.push(`${say(key(k))}: ${field(k)}`)
      }
      const label = name === null ? '[Object: null prototype] ' : name && name !== (list ? 'Array' : 'Object') ? `${name} ` : ''
      return say(label + (list ? `[${parts.join(', ')}]` : `{${parts.join(', ')}}`))
    }
    return { text: walk(x, 0), deep }
  }
  // What is shown and the whole of it. A string printed at the top level stays plain, as in Node.
  const print = (x, plain) => {
    if (plain && typeof x === 'string') return [x, x]
    const shown = render(x, 6)
    return [shown.text, shown.deep ? render(x, 100).text : shown.text]
  }
  const hash = s => {
    let a = 0xdeadbeef, b = 0x41c6ce57
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i)
      a = Math.imul(a ^ c, 2654435761)
      b = Math.imul(b ^ c, 1597334677)
    }
    a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909)
    b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909)
    return `${s.length}:${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}`
  }
  onmessage = async ({ data: j }) => {
    onmessage = null
    const names = ['m', '__all', 'require'], line = j.kind === 'line'
    try { new Function(j.name, ''); if (j.name && !names.includes(j.name)) names.push(j.name) } catch {}
    const make = body => new Function(...names, body)
    const wrapped = line ? `return (async () => (\n${j.code}\n))()` : `return (async () => {\n${j.code}\n})()`
    try { make(wrapped) } catch (e) { return reply({ phase: 'typo', msg: print(e, true)[0] }) }
    let ns
    try { ns = await import(j.url) } catch (e) { return reply({ phase: 'load', msg: print(e, true)[0].slice(0, 300) }) }
    const d = ns.default, all = new Proxy({}, { get: (_, k) => k in ns ? ns[k] : d?.[k], has: (_, k) => k in ns || (d != null && k in Object(d)) })
    const m = typeof d === 'function' ? d : all, out = [], whole = []
    const need = s => { if (s === j.pkg) return m; throw Error(`${s} is another package`) }
    const args = names.map(n => n === '__all' ? all : n === 'require' ? need : m)
    let size = 0
    const put = parts => {
      const full = parts.map(p => p[1]).join(' ')
      if ((size += full.length + 1) > BIG) flood()
      whole.push(full)
      if (out.length < 200) out.push(parts.map(p => p[0]).join(' ').slice(0, 2000))
    }
    const log = (...a) => {
      try { put(a.map(x => print(x, true))) } catch (e) { if (e !== FLOOD) throw e }
    }
    if (!line) for (const k of ['log', 'info', 'warn', 'error', 'debug']) console[k] = log
    // The output as far as we show it. A hash of all of it tells apart two that look the same.
    const printed = (msg = '') => {
      const shown = out.join('\n').slice(0, 4000), full = whole.join('\n'), cut = shown !== full || msg.length > 500
      return { out: shown, cut, hash: cut ? hash(`${full}\n${msg}`) : '' }
    }
    reply({ phase: 'loaded' })
    try {
      try {
        let v
        if (line) v = await make(wrapped)(...args)
        else {
          let plain
          // Direct eval gives the last value for free. Code with a top level await cannot use it.
          try { make(`return () => {\n${j.code}\n}`); plain = true } catch { plain = false }
          v = plain ? await new Function(...names, '__code', 'return eval(__code)')(...args, j.code) : await make(wrapped)(...args)
          if (v !== undefined) put([print(v, false)])
        }
        reply({ phase: 'done', value: line ? typeof v === 'boolean' ? String(v) : print(v, false)[0].slice(0, 200) : null, answer: line && typeof v === 'boolean' ? v : null, ...printed() })
      } catch (e) {
        if (e === FLOOD) return
        const stack = String(e?.stack ?? ''), a = stack.search(/https:\/\/cdn\.jsdelivr\.net/), b = stack.search(/blob:|<anonymous>:\d|> Function|> eval/)
        const msg = print(e, true)[0]
        reply({ phase: 'threw', msg: msg.slice(0, 500), from: a >= 0 && (b < 0 || a < b) ? 'package' : 'line', ...printed(msg) })
      }
    } catch (e) {
      if (e !== FLOOD) throw e
    }
  }
}
const src = URL.createObjectURL(new Blob([`(${inside})()`], { type: 'text/javascript' }))
// Pasted code can post anything, so the frame builds every reply from known fields.
const text = (x, most) => typeof x === 'string' ? x.slice(0, most) : ''
const clean = (r, id) => ({ id, phase: r.phase, msg: text(r.msg, 500), out: text(r.out, 4000), value: text(r.value, 200), answer: typeof r.answer === 'boolean' ? r.answer : null, from: r.from === 'package' ? 'package' : 'line', cut: r.cut === true, hash: text(r.hash, 64) })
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
      } else if ((loaded ? ['done', 'threw', 'flood'] : ['typo', 'load']).includes(r.phase)) end(r)
    }
    w.onerror = x => { if (!loaded) end({ phase: 'load', msg: x.message || 'The worker stopped' }) }
    w.postMessage(j)
  }
  port.postMessage({ ready: true })
}
