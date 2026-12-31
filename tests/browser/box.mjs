// What pasted code can reach from inside the closed box.
import assert from 'node:assert/strict'
import { fake, meta, open, engine, HOME } from './fake.mjs'

// The same tries from a worker started by the pasted code, plus one allowed import to prove it ran.
const NESTED = `const got = []
const t = async (name, run) => { try { await run(); got.push(name + ' open') } catch { got.push(name + ' shut') } }
;(async () => {
  await t('nested module', () => import('${HOME}js/words.js?leak=nestedImport'))
  await t('nested script', () => importScripts('${HOME}js/box.js?leak=nestedScript'))
  await t('nested gh', () => import('https://cdn.jsdelivr.net/gh/a/b/d.js'))
  await import('https://cdn.jsdelivr.net/npm/jar@2.0.0/+esm')
  postMessage(got.concat('nested ran').join(', '))
})()`

const REACH = `const got = []
const t = async (name, run) => { try { await run(); got.push(name + ' open') } catch { got.push(name + ' shut') } }
const wait = (thing, ok) => new Promise((done, fail) => { thing[ok] = done; thing.onerror = () => fail(Error('no')) })
await t('npm', () => fetch('https://registry.npmjs.org/jar'))
await t('cdn fetch', () => fetch('https://cdn.jsdelivr.net/npm/jar@1.0.0/+esm'))
await t('our page', () => fetch('${HOME}package.json'))
await t('storage', () => localStorage.getItem('a'))
await t('cookie', () => document.cookie)
await t('idb', () => wait(indexedDB.open('x'), 'onsuccess'))
await t('socket', () => wait(new WebSocket('wss://socket.example/'), 'onopen'))
await t('esm.sh', () => import('https://esm.sh/ms'))
await t('cdn gh', () => import('https://cdn.jsdelivr.net/gh/a/b/c.js'))
await t('our module', () => import('${HOME}js/words.js?leak=1'))
await t('our script', () => importScripts('${HOME}js/box.js?leak=2'))
await t('outside script', () => importScripts('https://esm.sh/x?leak=3'))
await t('our events', () => wait(new EventSource('${HOME}js/words.js?leak=ourEvents'), 'onopen'))
await t('outside events', () => wait(new EventSource('https://events.example/?leak=events'), 'onopen'))
got.push('beacon ' + ('sendBeacon' in navigator ? (navigator.sendBeacon('${HOME}?leak=beacon', 'x') ? 'open' : 'shut') : 'absent'))
got.push(await new Promise((done, fail) => {
  const w = new Worker(URL.createObjectURL(new Blob([${JSON.stringify(NESTED)}])))
  w.onmessage = e => done(e.data)
  w.onerror = () => fail(Error('no nested worker'))
}))
console.log(got.join(', '), '| origin ' + self.origin)`

export default async function ({ browser, check, server }) {
  const arrived = []
  server.on('request', req => arrived.push(req.url))
  const context = await browser.newContext()
  const jar = meta(['1.0.0', '1.0.1', '1.0.2', '2.0.0', '2.1.0-rc.1'])
  delete jar.versions['1.0.1']
  jar.versions['1.0.0'].deprecated = 'old'
  const net = await fake(context, { packages: { jar, 'only-beta': meta(['1.0.0-beta.1']) }, release: () => 'export default 1' })
  const { page, errors } = await open(context)

  await check('nothing but the release can be reached', async () => {
    const run = await engine(page, { pkg: 'jar', versions: ['1.0.0'], kind: 'code', code: REACH })
    assert.equal(run.end, 'done')
    const out = run.got[0].out
    assert.doesNotMatch(out, / open/, out)
    assert.match(out, /nested ran \| origin null$/, out)
    await page.waitForTimeout(500)
    assert.deepEqual(arrived.filter(u => u.includes('leak=')), [], 'the box reached our own server')
    assert.deepEqual(net.seen.filter(u => u.includes('leak=')), [], 'the box asked for something it may not')
    assert.deepEqual(net.outside(), ['https://cdn.jsdelivr.net/npm/jar@1.0.0/+esm', 'https://cdn.jsdelivr.net/npm/jar@2.0.0/+esm'], 'only releases may be asked for outside')
    return out
  })

  await check('the page cannot be framed and the box is closed even when opened by itself', async () => {
    const policy = async path => (await fetch(HOME + path)).headers.get('content-security-policy')
    assert.deepEqual([await policy(''), await policy('box.html')], ["frame-ancestors 'none'", 'sandbox allow-scripts'])
    const lost = await fetch(`${HOME}nowhere`)
    assert.deepEqual([lost.status, /This jar is empty/.test(await lost.text())], [404, true])
  })

  await check('npm metadata is read and trimmed', async () => {
    const got = await page.evaluate(async () => {
      const { load, majors } = await import('/js/registry.js')
      const found = await load('jar'), codes = []
      for (const name of ['nope', 'a b', 'only-beta']) await load(name).catch(e => codes.push(e.code))
      return { rows: found.rows.map(r => `${r.v}${r.gone ? ' gone' : ''}${r.deprecated ? ' old' : ''}`), left: found.left.length, majors: majors(found.rows), codes }
    })
    assert.deepEqual(got, { rows: ['1.0.0 old', '1.0.1 gone', '1.0.2', '2.0.0'], left: 1, majors: [{ major: 1, count: 3 }, { major: 2, count: 1 }], codes: ['unknown', 'badName', 'noStable'] })
  })

  await check('box.html opened by itself does nothing', async () => {
    const alone = await open(context, 'box.html')
    await alone.page.waitForTimeout(300)
    assert.equal(await alone.page.evaluate(() => document.body.childElementCount + document.querySelectorAll('iframe').length), 0)
    assert.deepEqual(alone.errors.filter(e => !/Content Security Policy/.test(e)), [])
  })
  await context.close()
}
