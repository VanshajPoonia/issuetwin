import { test } from 'node:test'
import assert from 'node:assert/strict'
import { auto, mark, next } from '../js/verdict.js'
import { answer } from '../js/story.js'

const rows = (...outs) => outs.map((out, i) => ({ v: `4.${i}.0`, out, state: out === null ? 'none' : 'ran', why: '' }))
const states = (list, bad) => mark(list, bad).map(r => r.state[0]).join('')
const STOP = 'Stopped: TypeError: m.x is not a function'

test('code that says true and false needs no press', () => {
  const list = rows(STOP, 'true', 'false', null, 'true')
  assert.equal(states(list, auto(list)), 'nobno')
  assert.equal(mark(list, auto(list))[0].why, 'threw an error: TypeError: m.x is not a function')
  assert.equal(states(rows('true', 'true'), auto(rows('true', 'true'))), 'oo')
})

test('nothing is claimed by itself when that could be wrong', () => {
  for (const outs of [['false', 'false'], ['1', 'true'], [STOP, STOP], ['Nothing printed'], [null], ["'true'", 'false']]) assert.equal(auto(rows(...outs)), null, outs.join())
})

test('the person says which answer is the bug', () => {
  const zod = rows('Stopped: email', 'Stopped: uuid', '[UUID] This should not happen', 'Nothing printed')
  assert.equal(states(zod, new Set(['[UUID] This should not happen'])), 'nnbo')
  const crash = rows('1', STOP, '1')
  assert.equal(states(crash, new Set([STOP])), 'obo', 'a stop can be the bug')
  const long = [{ v: '1.0.0', out: 'same start', hash: 'a', state: 'ran' }, { v: '1.0.1', out: 'same start', hash: 'b', state: 'ran' }]
  assert.equal(states(long, new Set([answer(long[1])])), 'ob', 'the hash tells two long answers apart')
  const blind = rows('Box {}', '1')
  blind[0].unseen = true
  assert.deepEqual([states(blind, new Set(['1'])), states(blind, new Set(['Box {}']))], ['ob', 'bo'], 'the text we show decides, also for a value we cannot see into')
  assert.equal(crash[1].state, 'ran', 'the rows themselves never change, so a mark can be taken back')
})

test('the next step', () => {
  const g = (major, ...outs) => ({ major, rows: mark(rows(...outs), new Set(['false'])) })
  const gone = { kind: 'update', since: '4.2.0', sure: true, open: false, other: false }
  assert.deepEqual(next([g(4, 'true', 'false', 'true', 'true')], 4), { ...gone, to: '4.3.0' })
  assert.deepEqual(next([g(4, 'true', 'false', 'true', 'true', null)], 4), { ...gone, to: '4.3.0', open: true }, 'the newest one could not run')
  assert.deepEqual(next([g(4, 'true', 'false', 'true', STOP)], 4), { ...gone, to: '4.2.0', open: true }, 'the newest one crashed')
  assert.deepEqual(next([g(4, 'true', 'false', null, 'true')], 4), { ...gone, since: '4.3.0', to: '4.3.0', sure: false })
  assert.deepEqual(next([g(4, '29', 'false', 'Invalid Date')], 4), { ...gone, to: '4.2.0', other: true }, 'another answer than before the bug')
  assert.deepEqual(next([g(4, 'true', 'false')], 4), { kind: 'file' })
  assert.deepEqual(next([g(1, 'true', 'false')], 4), { kind: 'newest', major: 4 })
  assert.deepEqual(next([g(1, 'true', 'false'), g(4, 'true', 'true')], 4), { kind: 'clean', to: '4.1.0', some: false })
  assert.deepEqual(next([g(1, 'true', 'false'), g(4, 'true', null)], 4), { kind: 'clean', to: '4.0.0', some: true }, 'never had it needs every release')
  for (const outs of [['true', 'true'], ['false', null], [null, null]]) assert.deepEqual(next([g(4, ...outs)], 4), { kind: 'none' }, outs.join())
})
