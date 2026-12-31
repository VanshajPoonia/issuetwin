import { test } from 'node:test'
import assert from 'node:assert/strict'
import { judge, output } from '../js/judge.js'

const done = answer => ({ phase: 'done', answer, value: answer === null ? '3600000' : String(answer), out: '' })
const threw = (from, msg = 'TypeError: x is undefined') => ({ phase: 'threw', from, msg, out: '' })

// true, false, anything else, error from the package, error from the line
const TABLE = {
  true: ['ok', 'bug', 'none', 'none', 'none'],
  throws: ['bug', 'bug', 'bug', 'ok', 'none'],
  runs: ['ok', 'ok', 'ok', 'bug', 'none']
}
const REPLIES = [done(true), done(false), done(null), threw('package'), threw('line')]

test('every cell of the table', () => {
  for (const [want, cells] of Object.entries(TABLE)) assert.deepEqual(REPLIES.map(r => judge(r, want).state), cells, want)
})

test('the browser build is never the bug', () => {
  for (const msg of ['Error: Could not dynamically require "x"', 'ReferenceError: process is not defined', 'ReferenceError: Buffer is not defined', 'Error: Failed to bundle']) {
    assert.deepEqual(judge(threw('package', msg), 'runs'), { state: 'none', why: 'no browser build' }, msg)
    assert.equal(output(threw('package', msg)), null)
  }
})

test('too slow and not loaded are unknown', () => {
  for (const want of Object.keys(TABLE)) {
    assert.deepEqual(judge({ phase: 'slow' }, want), { state: 'none', why: 'not finished in 2 seconds' })
    assert.equal(judge({ phase: 'slowLoad' }, want).state, 'none')
    assert.equal(judge({ phase: 'load', msg: 'x' }, want).state, 'none')
  }
})

test('reasons', () => {
  assert.equal(judge(done(null), 'true').why, 'gave 3600000 and not true or false')
  assert.deepEqual(judge(threw('package', 'RangeError: no'), 'true'), { state: 'none', why: 'threw an error: RangeError: no', threw: 'package' })
})

test('what a release printed', () => {
  assert.equal(output({ phase: 'done', out: 'a\nb' }), 'a\nb')
  assert.equal(output({ phase: 'done', out: '' }), 'Nothing printed')
  assert.equal(output({ phase: 'threw', msg: 'Error: no', out: 'a' }), 'a\nStopped: Error: no')
  assert.equal(output(threw('line', 'Error: no')), 'Stopped: Error: no')
  for (const phase of ['load', 'slow', 'slowLoad']) assert.equal(output({ phase }), null)
})

test('printing too much is could not run', () => {
  for (const want of ['true', 'throws', 'runs']) assert.deepEqual(judge({ phase: 'flood' }, want), { state: 'none', why: 'printed too much' })
  assert.equal(output({ phase: 'flood' }), null)
})
