// What the frame lets through, and that a run only ends done with every release answered.
import assert from 'node:assert/strict'
import { fake, meta, open } from './fake.mjs'

// Talks to the box the way the engine does, and keeps every message as it arrives.
const raw = (page, code, ms = 1500) => page.evaluate(({ code, ms }) => new Promise(done => {
  const frame = document.createElement('iframe'), got = []
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.src = 'box.html'
  frame.hidden = true
  frame.onload = () => {
    const channel = new MessageChannel()
    channel.port1.onmessage = ({ data }) => {
      got.push(data)
      if (got.length === 1) channel.port1.postMessage({ id: 1, pkg: 'jar', name: 'jar', kind: 'code', code, url: 'https://cdn.jsdelivr.net/npm/jar@1.0.0/+esm' })
    }
    frame.contentWindow.postMessage('open', '*', [channel.port2])
  }
  document.body.append(frame)
  setTimeout(() => { frame.remove(); done(got) }, ms)
}), { code, ms })

const FIELDS = ['answer', 'cut', 'from', 'hash', 'id', 'msg', 'out', 'phase', 'value']

export default async function ({ browser, check }) {
  async function setup(release = () => 'export default 1') {
    const context = await browser.newContext()
    await fake(context, { packages: { jar: meta(['1.0.0', '1.0.1', '1.0.2', '1.0.3', '1.0.4']) }, release })
    return { context, ...await open(context) }
  }
  const one = async (title, code, test, release, ms) => check(title, async () => {
    const { context, page } = await setup(release)
    const got = await raw(page, code, ms)
    await context.close()
    assert.deepEqual(got[0], { ready: true })
    test(got.slice(1))
  })
  const answer = (got, phase, out) => assert.deepEqual(got.map(r => [r.phase, r.out]), [[phase, out]], JSON.stringify(got))

  await one('a second loaded does not restart the 2 seconds', 'setInterval(() => postMessage({ box: 1, phase: "loaded" }), 500); await new Promise(() => {})',
    got => answer(got, 'slow', ''), undefined, 4500)

  await one('only known fields pass, with their types forced', 'postMessage({ box: 1, phase: "done", out: { a: 1 }, msg: 5, value: 7, answer: "yes", from: "me", cut: "x", hash: {}, ready: true, extra: 1, id: 99 })', got => {
    assert.equal(got.length, 1)
    assert.deepEqual(Object.keys(got[0]).sort(), FIELDS)
    assert.deepEqual(got[0], { phase: 'done', out: '', msg: '', value: '', answer: null, from: 'line', cut: false, hash: '', id: 1 })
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
}
