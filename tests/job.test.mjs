import { test } from 'node:test'
import assert from 'node:assert/strict'
import { choose, first, verdict } from '../js/job.js'

const found = versions => ({ rows: versions.map(v => ({ v, date: '2020-01-01', gone: false })), left: [{ v: '2.0.0-beta.1' }, { v: '3.0.0-beta.1' }] })
const picked = (...args) => choose(found(['1.0.0', '1.1.0', '2.0.0', '2.1.0']), ...args)
const versions = run => run.rows.map(r => r.v)

test('the newest major, one major, every release and everything since one release', () => {
  assert.deepEqual(versions(picked('newest')), ['2.0.0', '2.1.0'])
  assert.deepEqual(versions(picked('1')), ['1.0.0', '1.1.0'])
  assert.deepEqual([versions(picked('all')).length, picked('all').all, picked('all').left], [4, true, 1])
  const since = picked('newest', '1.1.0')
  assert.deepEqual([versions(since), since.groups.map(g => g.major), since.all, since.every], [['1.1.0', '2.0.0', '2.1.0'], [1, 2], true, 3])
  assert.deepEqual([picked('newest', '2.0.0').all, picked('newest').left, picked('newest').every], [false, 1, 4])
})

const finished = (outs, more = {}) => {
  const run = { pkg: 'jar', source: 'm', want: 'true', sent: [], ms: 0, ...choose(found(outs.map((_, i) => `1.0.${i}`)), 'newest'), ...more }
  outs.forEach((out, i) => Object.assign(run.rows[i], out === null ? { state: 'none', why: 'no browser build' } : { state: 'ran', out }))
  return run
}

test('code that says true or false names the bug itself', () => {
  const run = finished(['true', 'false', 'true']), { bad, said } = first(run)
  assert.deepEqual([[...bad], said], [['false'], false])
  const told = verdict(run, bad, said)
  assert.equal(told.found.headline, 'Born in 1.0.1. Gone in 1.0.2.')
  assert.equal(told.step.kind, 'update')
})

test('code that says something else leaves the question open', () => {
  const run = finished(['1', '2', '2']), { bad } = first(run)
  assert.equal(bad, null)
  const told = verdict(run, bad, false)
  assert.equal(told.found.headline, 'The answer changed once.')
  assert.deepEqual([told.lives, told.kinds.size, told.step.kind], [false, 2, 'none'])
})
