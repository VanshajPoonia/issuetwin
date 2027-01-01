import { test } from 'node:test'
import assert from 'node:assert/strict'
import { write, readLink, digest } from '../js/link.js'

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
