// What the frame lets through, and that a run only ends done with every release answered.
import assert from 'node:assert/strict'
import { fake, meta, open } from './fake.mjs'

// Talks to the box the way the engine does, and keeps every message as it arrives.
const raw = (page, code, kind = 'code') => page.evaluate(([code, kind]) => new Promise(done => {
  const frame = document.createElement('iframe'), got = []
  // Waits for the reply however slow the machine is, then a moment more for any that should not follow.
  const end = () => { frame.remove(); done(got) }
  let timer = setTimeout(end, 90000)
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.src = 'box.html'
  frame.hidden = true
  frame.onload = () => {
    const channel = new MessageChannel()
    channel.port1.onmessage = ({ data }) => {
      got.push(data)
      if (got.length > 1) {
        clearTimeout(timer)
        timer = setTimeout(end, 500)
      }
      if (got.length === 1) channel.port1.postMessage({ id: 1, pkg: 'jar', names: ['jar'], parts: [], kind, code, url: 'https://cdn.jsdelivr.net/npm/jar@1.0.0/+esm' })
    }
    frame.contentWindow.postMessage('open', '*', [channel.port2])
  }
  document.body.append(frame)
}), [code, kind])

const FIELDS = ['answer', 'at', 'cut', 'from', 'hash', 'id', 'msg', 'out', 'phase', 'unseen', 'value']

export default async function ({ browser, check }) {
  async function setup(release = () => 'export default 1') {
    const context = await browser.newContext()
    await fake(context, { packages: { jar: meta(['1.0.0', '1.0.1', '1.0.2', '1.0.3', '1.0.4']) }, release })
    return { context, ...await open(context) }
  }
  const one = async (title, code, test, release) => check(title, async () => {
    const { context, page } = await setup(release)
    const got = await raw(page, code)
    await context.close()
    assert.deepEqual(got[0], { ready: true })
    test(got.slice(1))
  })
  const answer = (got, phase, out) => assert.deepEqual(got.map(r => [r.phase, r.out]), [[phase, out]], JSON.stringify(got))

  await one('a second loaded does not restart the 2 seconds', 'setInterval(() => postMessage({ box: 1, phase: "loaded" }), 500); await new Promise(() => {})',
    got => answer(got, 'slow', ''))

  await one('only known fields pass, with their types forced', 'postMessage({ box: 1, phase: "done", out: { a: 1 }, msg: 5, value: 7, answer: "yes", from: "me", cut: "x", hash: {}, ready: true, extra: 1, id: 99 })', got => {
    assert.equal(got.length, 1)
    assert.deepEqual(Object.keys(got[0]).sort(), FIELDS)
    assert.deepEqual(got[0], { phase: 'done', at: 0, out: '', msg: '', value: '', answer: null, from: 'line', cut: false, hash: '', unseen: false, id: 1 })
  })

  await one('pasted code cannot say ready', 'postMessage({ box: 1, ready: true }); console.log(1)',
    got => { answer(got, 'done', '1'); assert.ok(!got.some(r => 'ready' in r)) })

  await one('after loading a typo or a failed load is ignored', 'postMessage({ box: 1, phase: "typo" }); postMessage({ box: 1, phase: "load" }); console.log(7)',
    got => answer(got, 'done', '7'))

  await one('before loading a package cannot send an answer', 'console.log(m.default)',
    got => answer(got, 'done', '1'), () => 'self.postMessage({ box: 1, phase: "done", out: "FORGED" }); export default 1')

  await one('an error thrown later does not say the release failed to load', 'setTimeout(() => { throw Error("late") }); await new Promise(r => setTimeout(r, 200)); console.log("end")',
    got => answer(got, 'done', 'end'))

  const said = async code => {
    const { context, page } = await setup()
    const got = await raw(page, code)
    await context.close()
    assert.equal(got.length, 2, JSON.stringify(got).slice(0, 300))
    return got[1]
  }

  await check('values are printed apart', async () => {
    const code = [
      "console.log(null, NaN, -0, undefined, {a: undefined}, {}, 10n, Symbol('s'), /a/g, new Date(0))",
      "console.log(new Map([['a', 1]]), new Set([1]), new Uint8Array([1, 2]), [1, '1'], [undefined, , 'y'])",
      "class Dog { name = 'rex' }",
      "console.log(new Dog(), { get x() { console.log('CALLED'); return 1 } })",
      "const a = { n: 1 }; a.self = a",
      "console.log(a, 'plain', 1)",
      "'last'"
    ].join('\n')
    assert.equal((await said(code)).out, [
      "null NaN -0 undefined {a: undefined} {} 10n Symbol(s) /a/g Date 1970-01-01T00:00:00.000Z",
      "Map(1) {'a' => 1} Set(1) {1} Uint8Array(2) [1, 2] [1, '1'] [undefined, empty, 'y']",
      "Dog {name: 'rex'} {x: [getter]}",
      "{n: 1, self: [circular]} plain 1",
      "'last'"
    ].join('\n'))
    assert.equal((await said('1')).out, '1')
    assert.equal((await said("'1'")).out, "'1'")
  })

  await check('two outputs that differ past what we show are not called the same', async () => {
    const pairs = [
      i => `for (let i = 0; i < 300; i++) console.log(i < 250 ? i : '${i}' + i)`,
      i => `'x'.repeat(5000) + ${i}`,
      i => `({a: {b: {c: {d: {e: {f: {g: {h: ${i}}}}}}}}})`
    ]
    for (const pair of pairs) {
      const one = await said(pair(1)), two = await said(pair(2))
      assert.equal(one.out, two.out, 'the same as far as we show')
      assert.ok(one.cut && two.cut && one.hash && one.hash !== two.hash, JSON.stringify([one.cut, one.hash, two.hash]))
    }
    assert.match((await said(pairs[2](1))).out, /g: \[deeper\]/)
    const short = await said('console.log(1)')
    assert.deepEqual([short.cut, short.hash], [false, ''])
  })

  await check('more than 1 MB of output could not run', async () => {
    assert.equal((await said("console.log('y'.repeat(2e6))")).phase, 'flood')
    assert.equal((await said("const s = 'y'.repeat(1e5); for (;;) console.log(s)")).phase, 'flood')
    assert.equal((await said("try { console.log('y'.repeat(2e6)) } catch {} 1")).phase, 'flood')
    assert.equal((await said("Array(1e7).fill({})")).phase, 'flood')
  })

  await check('a package with no default function can be listed', async () => {
    const code = [
      "const seen = []",
      "for (const k in m) seen.push(k)",
      "console.log(Object.keys(m).join(), seen.join(), Object.keys({ ...m }).join(), Object.keys(__all).join())",
      "console.log('format' in m, 'nope' in m, Object.keys(m).includes('format'), m.format(), m)",
      "m.n = 9; m.extra = 1",
      "console.log(m.n, m.extra)"
    ].join('\n')
    const listed = async source => {
      const { context, page } = await setup(() => source)
      const got = (await raw(page, code))[1]
      await context.close()
      assert.equal(got.phase, 'done', JSON.stringify(got))
      return got.out.split('\n')
    }
    const named = await listed('export const format = () => 1; export const n = 2')
    assert.deepEqual(named.slice(0, 2), ['format,n format,n format,n format,n', 'true false true 1 {format: a function, n: 2}'])
    const object = await listed('export default { format: () => 1, n: 3 }; export const also = 4')
    assert.deepEqual(object.slice(0, 2), ['also,format,n also,format,n also,format,n also,format,n', 'true false true 1 {also: 4, format: a function, n: 3}'])
  })

  await check('URL and errors are printed with what they hold', async () => {
    const code = [
      "console.log(new URL('https://a.example/x?y=1'), new URLSearchParams('a=1&b=2'))",
      "console.log(Object.assign(new Error('boom'), { code: 'E1' }))",
      "console.log(new TypeError('top', { cause: new RangeError('under') }))",
      "const loop = new Error('loop'); loop.cause = loop",
      "console.log(loop)",
      "console.table([{ a: 1 }]); console.dir({ b: 2 }, { depth: 0 })",
      "throw Object.assign(new Error('stop', { cause: 'why' }), { status: 7 })"
    ].join('\n')
    const got = await said(code)
    assert.equal(got.out, [
      "URL https://a.example/x?y=1 URLSearchParams a=1&b=2",
      "Error: boom {code: 'E1'}",
      "TypeError: top {cause: RangeError: under}",
      "Error: loop {cause: [circular]}",
      "[{a: 1}]",
      "{b: 2}"
    ].join('\n'))
    assert.equal(got.msg, "Error: stop {cause: 'why', status: 7}")
  })

  await check('a value we cannot see into is marked', async () => {
    const hidden = {
      function: '(() => 1)',
      getter: '({ get a() { return 1 } })',
      iterator: '([1, 2].values())',
      generator: '((function* () {})())',
      'not enumerable': "Object.defineProperty({}, 'a', { value: 1 })",
      'private field': 'new (class Box { #v = 1 })()',
      'class instance': 'new (class Dog { name = 1 })()',
      'weak map': 'new WeakMap()',
      promise: '[Promise.resolve(1)]',
      'own error class': "new (class Oops extends Error {})('x')",
      'extra on a date': 'Object.assign(new Date(0), { a: 1 })',
      thrown: "(() => { throw new (class Oops extends Error {})('x') })()"
    }
    for (const [what, source] of Object.entries(hidden)) assert.equal((await said(`console.log(${source})`)).unseen, true, what)
    const plain = "console.log(1, 'a', null, {a: [1]}, Object.create(null), new Map([[1, 2]]), new Set([1]), new Date(0), /a/g, new Uint8Array(2), new URL('https://a.example'), new Error('x'), 'x'.match(/x/))"
    assert.equal((await said(plain)).unseen, false)
  })

  await check('the engine takes ready once', async () => {
    const { context, page } = await setup()
    // A box that says ready twice and answers late.
    const fakeBox = `<script>onmessage = e => { const port = e.ports[0]; port.onmessage = ({ data: j }) => setTimeout(() => port.postMessage({ id: j.id, phase: 'done', out: '1' }), j.id * 100); port.postMessage({ ready: true }); port.postMessage({ ready: true }) }</script>`
    await page.route('**/box.html', route => route.fulfill({ contentType: 'text/html', body: fakeBox }))
    const found = await page.evaluate(async () => {
      const { startRun } = await import('/js/engine.js')
      const rows = [0, 1, 2, 3, 4].map(i => ({ v: `1.0.${i}`, state: 'wait' }))
      const run = startRun({ pkg: 'jar', rows, kind: 'code', code: '1', onRow: (i, result) => Object.assign(rows[i], result), onCount: () => {} })
      const { end } = await run.finished
      return { end, waiting: rows.filter(r => r.state === 'wait').length }
    })
    await context.close()
    assert.deepEqual(found, { end: 'done', waiting: 0 })
  })

  await check('a forged ready cannot end a run with releases still waiting', async () => {
    const { context, page } = await setup((pkg, v) => `export default Object.assign(() => 1, { v: '${v}' })`)
    const found = await page.evaluate(async () => {
      const { startRun } = await import('/js/engine.js')
      const rows = [0, 1, 2, 3, 4].map(i => ({ v: `1.0.${i}`, state: 'wait' }))
      const code = 'if (m.v === "1.0.3") { postMessage({ box: 1, ready: true }); await new Promise(() => {}) } console.log(1)'
      const run = startRun({ pkg: 'jar', rows, kind: 'code', code, onRow: (i, result) => Object.assign(rows[i], result), onCount: () => {} })
      const { end } = await run.finished
      return { end, waiting: rows.filter(r => r.state === 'wait').map(r => r.v) }
    })
    await context.close()
    assert.deepEqual(found, { end: 'done', waiting: [] })
  })

  const listed = async (source, code = '') => {
    const { context, page } = await setup(() => source)
    const got = (await raw(page, code, 'names')).slice(1)
    await context.close()
    assert.equal(got.length, 1, JSON.stringify(got).slice(0, 300))
    return got[0]
  }

  await check('the kind names lists what a package gives out and runs no pasted code', async () => {
    const source = [
      'export const format = 1',
      'class Base { static old() {} }',
      'class Main extends Base { static make() {} }',
      'Main.extra = 1',
      'Main.__secret = 1',
      'Object.defineProperty(Main, "lazy", { get() { throw Error("a getter was called") }, enumerable: true })',
      'export default Main'
    ].join('\n')
    // Code that would be a typo, then code that would answer by itself.
    for (const code of ['this is not (javascript', 'postMessage({ box: 1, phase: "done", names: ["FORGED"] })']) {
      const got = await listed(source, code)
      assert.equal(got.phase, 'done', JSON.stringify(got))
      assert.deepEqual([...got.names].sort(), ['default', 'extra', 'format', 'lazy', 'make', 'old'])
    }
    const plain = await listed('export default Object.assign(new (class Pen { draw() {} })(), { ink: 1 })')
    assert.deepEqual([...plain.names].sort(), ['default', 'draw', 'ink'])
    assert.deepEqual((await listed('export default [1]')).names.sort(), ['0', 'default', 'length'])
  })

  await check('a package cannot send more or other than names', async () => {
    const forged = 'postMessage({ box: 1, phase: "loaded" }); postMessage({ box: 1, phase: "done", names: [5, { a: 1 }, "x".repeat(500), ...Array(4000).fill("n")], extra: 1, out: "y".repeat(9000) }); export default 1'
    const got = await listed(forged)
    assert.deepEqual(Object.keys(got).sort(), [...FIELDS, 'names'].sort())
    assert.ok(got.names.length <= 3000 && got.names.every(n => typeof n === 'string' && n.length <= 100), `${got.names.length}`)
    assert.deepEqual([got.cut, got.out.length, got.names[0].length], [true, 4000, 100])
    assert.deepEqual((await listed('postMessage({ box: 1, phase: "loaded" }); postMessage({ box: 1, phase: "done", names: "abc" }); export default 1')).names, [])
  })
}
