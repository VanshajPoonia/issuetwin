import { test } from 'node:test'
import assert from 'node:assert/strict'
import { life, changes, update } from '../js/story.js'

// o healthy, b bug, n could not run, w not run yet
const rows = s => [...s].map(c => ({ state: { o: 'ok', b: 'bug', n: 'none', w: 'wait' }[c] }))
const events = s => life(rows(s)).events.map(e => `${e.kind}@${e.i}${e.sure ? '' : '?'}`)

test('born and gone', () => {
  assert.deepEqual(events('obbo'), ['born@1', 'gone@3'])
  assert.equal(life(rows('obbo')).end, 'gone')
})

test('first seen is never claimed as born', () => {
  assert.deepEqual(events('bbo'), ['first@0?', 'gone@2'])
  assert.deepEqual(events('nbbnno'), ['first@1?', 'gone@5?'])
  assert.deepEqual(events('onb'), ['first@2?'])
})

test('back again', () => {
  assert.deepEqual(events('obobo'), ['born@1', 'gone@2', 'back@3', 'gone@4'])
})

test('ends', () => {
  assert.equal(life(rows('obn')).end, 'lastSeen')
  assert.equal(life(rows('obbww')).end, 'lastSeen')
  assert.equal(life(rows('nnn')).end, 'cannot')
  assert.equal(life(rows('oob')).end, 'alive')
  assert.equal(life(rows('ooo')).end, 'clean')
  assert.deepEqual(life(rows('obnn')).counts, { ok: 1, bug: 1, none: 2 })
})

test('update verdicts', () => {
  assert.deepEqual(update(rows('obob')), { verdict: 'breaks', at: 3, after: 2, sure: true })
  assert.deepEqual(update(rows('onb')), { verdict: 'breaks', at: 2, after: 0, sure: false })
  assert.equal(update(rows('nob')).verdict, 'unknown')
  assert.equal(update(rows('owo')).verdict, 'same')
  assert.equal(update(rows('bob')).verdict, 'stillFalse')
  assert.equal(update(rows('boo')).verdict, 'fixed')
})

test('the same output gets the same letter again', () => {
  const got = changes(['x', 'x', null, 'y', 'x'].map(out => ({ out })))
  assert.equal(got.kinds, 2)
  assert.deepEqual(got.groups.map(g => [g.letter, g.from, g.to, g.count, g.sure]), [[0, 0, 1, 2, false], [1, 3, 3, 1, false], [0, 4, 4, 1, true]])
})
