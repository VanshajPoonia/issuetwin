// The closed box. This page only runs inside a sandboxed frame, so it has no origin, storage or cookies.
'use strict'
const inside = async () => {
  const post = postMessage.bind(self)
  const reply = r => post({ box: 1, ...r })
  const BIG = 1e6, FLOOD = Symbol('flood')
  // The types whose text holds all of them. An instance of anything else may keep fields to itself.
  const KNOWN = new Set(['Object', 'Array', 'Map', 'Set', 'Date', 'RegExp', 'Number', 'String', 'Boolean', 'ArrayBuffer', 'DataView', 'URL', 'URLSearchParams', 'DOMException',
    'Error', 'EvalError', 'RangeError', 'ReferenceError', 'SyntaxError', 'TypeError', 'URIError', 'AggregateError', 'Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array',
    'Uint16Array', 'Int32Array', 'Uint32Array', 'Float16Array', 'Float32Array', 'Float64Array', 'BigInt64Array', 'BigUint64Array'].map(name => self[name]?.prototype))
  let flooded = false, unseen = false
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
  // Notes that something is there which the text does not show.
  const hidden = text => {
    unseen = true
    return text
  }
  // One value as text. Getters are not called. deep says something was left out below max levels.
  const render = (x, max) => {
    const open = new Set()
    let left = BIG, deep = false
    const say = s => (left -= s.length) < 0 ? flood() : s
    const key = k => typeof k === 'symbol' ? `[${String(k)}]` : /^[A-Za-z_$][\w$]*$/.test(k) ? k : quote(k)
    const walk = (x, level) => {
      if (typeof x === 'string') return say(quote(x))
      if (typeof x === 'function') return hidden(say('a function'))
      if (typeof x !== 'object' || x === null) return say(Object.is(x, -0) ? '-0' : typeof x === 'bigint' ? `${x}n` : String(x))
      if (open.has(x)) return say('[circular]')
      try {
        const proto = Object.getPrototypeOf(x)
        if (proto !== null && !KNOWN.has(proto)) unseen = true
        // A date or an address with fields of its own shows only its text.
        const only = (text, own = 0) => Reflect.ownKeys(x).length > own ? hidden(say(text)) : say(text)
        if (x instanceof Date) return only(Number.isNaN(Date.prototype.getTime.call(x)) ? 'Invalid Date' : `Date ${Date.prototype.toISOString.call(x)}`)
        if (x instanceof RegExp) return only(RegExp.prototype.toString.call(x), 1)
        if (x instanceof URL) return only(`URL ${URL.prototype.toString.call(x)}`)
        if (x instanceof URLSearchParams) return only(`URLSearchParams ${URLSearchParams.prototype.toString.call(x)}`)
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
        return hidden(say('[unreadable]'))
      }
    }
    const object = (x, level) => {
      const name = nameOf(x), inner = v => walk(v, level + 1), parts = []
      const field = k => {
        const d = Object.getOwnPropertyDescriptor(x, k)
        return !d ? say('empty') : d.get || d.set ? hidden(say(d.get && d.set ? '[getter/setter]' : d.get ? '[getter]' : '[setter]')) : inner(d.value)
      }
      const pair = k => `${say(key(k))}: ${field(k)}`, listed = k => Object.getOwnPropertyDescriptor(x, k).enumerable
      // An error is its name and message, then its own fields and what caused it.
      if (x instanceof Error) {
        const own = Reflect.ownKeys(x).filter(k => k !== 'stack' && k !== 'message' && k !== 'name')
        const fields = own.filter(k => k === 'cause' || k === 'errors' || listed(k))
        if (fields.length < own.length) unseen = true
        return say(`${x.name}: ${x.message}${fields.length ? ` {${fields.map(pair).join(', ')}}` : ''}`)
      }
      if ((x instanceof Map || x instanceof Set || x instanceof ArrayBuffer || x instanceof DataView) && Reflect.ownKeys(x).length) unseen = true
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
        if (ArrayBuffer.isView(x) && !(x instanceof DataView) && Reflect.ownKeys(x).length > items.length) unseen = true
        return say(`${name}(${items.length}) [${parts.join(', ')}]`)
      }
      const list = Array.isArray(x)
      if (list) for (let i = 0; i < x.length; i++) parts.push(field(i))
      for (const k of Reflect.ownKeys(x)) {
        if (list && typeof k === 'string' && /^(?:0|[1-9]\d*)$/.test(k)) continue
        if (listed(k)) parts.push(pair(k))
        else if (!(list && k === 'length')) unseen = true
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
  // The names a release gives out. Nothing but the package itself runs here.
  const listNames = async url => {
    let ns
    try { ns = await import(url) } catch (e) { return reply({ phase: 'load', msg: print(e, true)[0].slice(0, 300) }) }
    reply({ phase: 'loaded' })
    try {
      const found = new Set(Object.keys(ns))
      // What the default export holds, down to the types every object has. Getters are listed and never called.
      for (let at = ns.default; (typeof at === 'function' || typeof at === 'object') && at && at !== Function.prototype && !KNOWN.has(at); at = Object.getPrototypeOf(at)) {
        const skip = typeof at === 'function' ? ['length', 'name', 'prototype', 'caller', 'arguments'] : ['constructor']
        for (const k of Object.getOwnPropertyNames(at)) if (!skip.includes(k)) found.add(k)
      }
      // Two underscores in front mean private by habit.
      reply({ phase: 'done', names: [...found].filter(k => !k.startsWith('__')).slice(0, 3001) })
    } catch (e) {
      reply({ phase: 'threw', msg: print(e, true)[0].slice(0, 500) })
    }
  }
  onmessage = async ({ data: j }) => {
    onmessage = null
    if (j.kind === 'names') return listNames(j.url)
    const names = ['m', '__all', '__parts', 'require'], line = j.kind === 'line'
    for (const name of j.names) try { new Function(name, ''); if (name && !names.includes(name)) names.push(name) } catch {}
    const make = body => new Function(...names, body)
    // Code with a top level await that gives the value of its last line, or null when that line is not a statement of its own.
    const lastLine = code => {
      const lines = code.trimEnd().split('\n'), end = lines.pop().replace(/;\s*$/, ''), before = lines.findLast(l => l.trim()) ?? ''
      if (/^(?:[\s+\-/*%([`.,?:&|<>={]|(?:async\s+)?function\b|class\b)/.test(end) || /^\s*(?:for|while|do|if|else|\})/.test(before) && !before.trimEnd().endsWith('}')) return null
      try { return make(`return (async () => {\n${lines.join('\n')}\nreturn (\n${end}\n)})()`) } catch { return null }
    }
    const wrapped = line ? `return (async () => (\n${j.code}\n))()` : `return (async () => {\n${j.code}\n})()`
    try { make(wrapped) } catch (e) { return reply({ phase: 'typo', msg: print(e, true)[0] }) }
    const tried = await Promise.allSettled([j.url, ...j.parts.map(p => p.url)].map(url => import(url)))
    const at = tried.findIndex(t => t.status === 'rejected')
    if (at >= 0) return reply({ phase: 'load', at, msg: print(tried[at].reason, true)[0].slice(0, 300) })
    const shape = ns => {
      // A plain copy of what the package exports, so it can be listed. A getter stays a getter.
      const d = ns.default, copy = {}
      for (const from of [ns, typeof d === 'object' && d ? d : {}]) {
        for (const k of Object.keys(from)) {
          if (k === 'default' || Object.hasOwn(copy, k)) continue
          const { get } = Object.getOwnPropertyDescriptor(from, k)
          Object.defineProperty(copy, k, { enumerable: true, configurable: true, ...get ? { get: () => from[k] } : { value: from[k], writable: true } })
        }
      }
      const all = new Proxy(copy, {
        get: (_, k) => Object.hasOwn(copy, k) ? copy[k] : k in ns ? ns[k] : d?.[k],
        has: (_, k) => Object.hasOwn(copy, k) || k in ns || (d != null && k in Object(d))
      })
      return { m: typeof d === 'function' ? d : all, all }
    }
    const [{ m, all }, ...parts] = tried.map(t => shape(t.value)), out = [], whole = []
    const need = s => {
      const at = j.parts.findIndex(p => `${j.pkg}/${p.sub}` === s)
      if (s === j.pkg || at >= 0) return at < 0 ? m : parts[at].m
      throw Error(`${s} is another package`)
    }
    const args = names.map(n => n === '__all' ? all : n === '__parts' ? parts : n === 'require' ? need : m)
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
    if (!line) {
      for (const k of ['log', 'info', 'warn', 'error', 'debug']) console[k] = log
      // Their second argument only picks how it looks.
      console.table = console.dir = x => log(x)
    }
    // The output as far as we show it. A hash of all of it tells apart two that look the same.
    const printed = (msg = '') => {
      const shown = out.join('\n').slice(0, 4000), full = whole.join('\n'), cut = shown !== full || msg.length > 500
      return { out: shown, cut, hash: cut ? hash(`${full}\n${msg}`) : '', unseen }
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
          // 'await (x)' also reads as a call of something named await. A static block refuses that name.
          if (plain && /\bawait\b/.test(j.code)) try { make(`class X { static {\n${j.code}\n} }`) } catch { plain = false }
          v = plain ? await new Function(...names, '__code', 'return eval(__code)')(...args, j.code) : await (lastLine(j.code) ?? make(wrapped))(...args)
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
const clean = (r, id) => ({ id, phase: r.phase, at: Number.isInteger(r.at) ? r.at : 0, msg: text(r.msg, 500), out: text(r.out, 4000), value: text(r.value, 200), answer: typeof r.answer === 'boolean' ? r.answer : null, from: r.from === 'package' ? 'package' : 'line', cut: r.cut === true, hash: text(r.hash, 64), unseen: r.unseen === true })
// A list too long to send whole says so, because a cut list would show names as gone that are not.
const listed = (r, id) => {
  const names = Array.isArray(r.names) ? r.names : []
  return { ...clean(r, id), names: names.slice(0, 3000).filter(n => typeof n === 'string').map(n => n.slice(0, 100)), cut: names.length > 3000 }
}
if (self.origin === 'null' && parent !== self) onmessage = e => {
  if (e.source !== parent || e.data !== 'open' || !e.ports[0]) return
  onmessage = null
  const port = e.ports[0]
  port.onmessage = ({ data: j }) => {
    const w = new Worker(src)
    let t = setTimeout(() => end({ phase: 'slowLoad' }), j.loadMs ?? 20000), loaded = false, over = false
    const end = r => { if (over) return; over = true; clearTimeout(t); w.terminate(); port.postMessage((j.kind === 'names' ? listed : clean)(r, j.id)) }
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
