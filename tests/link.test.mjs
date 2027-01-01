import { test } from 'node:test'
import assert from 'node:assert/strict'
import { get } from 'node:http'
import { write, readLink, digest } from '../js/link.js'
import { serve } from '../tools/serve.mjs'

const life = { see: 'life', way: 'true', pkg: '@scope/name', major: '4', want: 'throws', codes: ["m('a+b & c#d=%20') === 1\n// 👨‍👩‍👧 ❤️ 🏳️‍🌈"] }
const update = { see: 'update', pkg: 'lodash', from: '4.16.6', to: '', codes: ['a', 'b'] }

test('there and back, with emoji', () => {
  assert.ok(write(life).startsWith('#see=life&way=true&pkg=%40scope%2Fname'))
  assert.deepEqual(readLink(write(life)), life)
  assert.deepEqual(readLink(write(update)), update)
  const changed = { see: 'life', way: 'changes', pkg: 'ms', major: 'all', codes: ['m(1)'] }
  assert.deepEqual(readLink(write(changed)), { ...changed, want: 'true' })
})

test('no link above 6000 characters', () => {
  const size = write({ ...life, codes: ['x'] }).length
  assert.equal(write({ ...life, codes: ['x'.repeat(6001 - size + 0)] })?.length, 6000)
  assert.equal(write({ ...life, codes: ['x'.repeat(6002 - size)] }), null)
})

test('a plain move is not a link', () => {
  for (const hash of ['', '#', '#see=life', '#see=project', '#top']) assert.equal(readLink(hash), null, hash)
})

test('hidden and direction changing characters are refused', () => {
  for (const c of ['\u202E', '\u2066', '\u200B', '\u200D', '\u2028', '\uFEFF', '\u0007', '\u{E0041}', '\u3164', '\u00AD']) {
    assert.deepEqual(readLink(write({ ...life, codes: [`m()${c}`] })), { problem: 'hidden' }, c.codePointAt(0).toString(16))
    assert.deepEqual(readLink(write({ ...life, pkg: `ms${c}` })), { problem: 'hidden' })
  }
  assert.equal(readLink(write({ ...life, codes: ['a\n\tb\r\n'] })).see, 'life')
})

test('broken links', () => {
  const bad = ['#pkg=ms', '#see=life&way=true&code=1', '#see=life&way=nope&pkg=ms&code=1', '#see=life&way=true&pkg=ms@1&code=1', '#see=life&way=true&pkg=ms&major=x&code=1', '#see=life&way=true&pkg=ms&want=x&code=1', '#see=project&pkg=ms&code=1', '#see=update&pkg=ms&from=latest&code=1', '#see=update&pkg=ms&from=1.0.0&code=+', `#see=update&pkg=ms&from=1.0.0${'&code=1'.repeat(6)}`]
  for (const hash of bad) assert.deepEqual(readLink(hash), { problem: 'bad' }, hash)
})

test('the answer that is the bug travels by a short name', () => {
  const marked = { ...life, way: 'changes', want: 'true', bug: [digest('2020-01-31'), digest('NaN')] }
  assert.deepEqual(readLink(write(marked)), marked)
  assert.ok(!write(marked).includes('2020-01-31'))
  assert.notEqual(digest('ab'), digest('ba'))
  assert.equal(new Set(Array.from({ length: 20000 }, (_, i) => digest(`answer ${i}`))).size, 20000)
  const link = bug => readLink(`#see=life&way=changes&pkg=ms&code=m&bug=${encodeURIComponent(bug)}`)
  for (const odd of ['A B', '<b>', '.', 'ab..cd', 'x', 'a'.repeat(17), Array(21).fill('ab').join('.')]) assert.ok(link(odd).problem, odd)
  assert.equal(link('').bug, undefined)
  assert.equal(write({ ...marked, bug: Array(21).fill('ab') }), null, 'no link that could not be opened')
})

test('a link can point at an issue', () => {
  const issue = { see: 'life', issue: { owner: 'colinhacks', repo: 'zod', number: 91 } }
  for (const hash of ['#see=life&issue=colinhacks/zod/91', '#see=life&issue=colinhacks%2Fzod%2F91']) assert.deepEqual(readLink(hash), issue, hash)
})

test('a link can carry a text, new lines and all', () => {
  const text = "import x from 'y'\n\tx('a+b & c#d')"
  assert.deepEqual(readLink(`#${new URLSearchParams({ see: 'life', text })}`), { see: 'life', text })
})

test('a link from outside that is odd, mixed, too long or hidden is refused', () => {
  for (const hash of [
    '#see=life&issue=', '#see=life&issue=a/b', '#see=life&issue=a/b/c', '#see=life&issue=a/b/1/2', '#see=life&issue=a/../1', '#see=life&issue=a%3F/b/1', `#see=life&issue=a/b/${'9'.repeat(11)}`,
    '#issue=a/b/1', '#see=update&issue=a/b/1', '#see=life&issue=a/b/1&text=x', '#see=life&issue=a/b/1&pkg=ms', '#see=life&text=x&code=1', '#see=life&text=+',
    `#see=life&text=${'x'.repeat(6000)}`
  ]) assert.deepEqual(readLink(hash), { problem: 'bad' }, hash.slice(0, 60))
  for (const hash of ['#see=life&text=m()%E2%80%AE', '#see=life&issue=a/b/1%E2%80%8B']) assert.deepEqual(readLink(hash), { problem: 'hidden' }, hash)
})

test('the changed address of an issue leads to its link, as _redirects says', async () => {
  const server = await serve(0)
  try {
    const at = path => fetch(`http://127.0.0.1:${server.address().port}${path}`, { redirect: 'manual' })
    for (const [path, to] of [['/colinhacks/zod/issues/91', '/#see=life&issue=colinhacks/zod/91'], ['/chartjs/Chart.js/issues/7', '/#see=life&issue=chartjs/Chart.js/7']]) {
      const got = await at(path)
      assert.deepEqual([got.status, got.headers.get('location')], [302, to], path)
    }
    for (const path of ['/a/b/issues', '/a/b/issues/1/x', '/a/issues/1', '/nothing']) assert.equal((await at(path)).status, 404, path)
    assert.equal((await at('/js/link.js')).status, 200)
    const named = host => new Promise((done, fail) => get({ port: server.address().port, host: '127.0.0.1', path: '/js/link.js', headers: { host }, agent: false }, res => { res.resume(); done(res.statusCode) }).on('error', fail))
    assert.deepEqual([await named('evil.test'), await named(`localhost:${server.address().port}`)], [404, 200])
  } finally {
    server.close()
  }
})
