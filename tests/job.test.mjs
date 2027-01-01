import { test } from 'node:test'
import assert from 'node:assert/strict'
import { choose, first, job, result, verdict } from '../js/job.js'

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

const END = { end: 'done', differs: false, unsure: '' }
const got = (outs, more, end = END) => result(finished(outs, more), end)

test('exit 1 when the bug is alive or the answer changed, 0 when not', () => {
  for (const [outs, exit, headline] of [
    [['true', 'false', 'false'], 1, 'Born in 1.0.1. Still alive.'],
    [['true', 'false', 'true'], 0, 'Born in 1.0.1. Gone in 1.0.2.'],
    [['true', 'true'], 0, 'Healthy in every 1.x release.'],
    // No release says true, so nobody said that false is the bug.
    [['false', 'false'], 0, 'Same answer in every release that could run.'],
    [['1', '2'], 1, 'The answer changed once.'],
    [['1', '1'], 0, 'Same answer in every release that could run.'],
    [[null, '1', '1'], 0, 'Same answer in every release that could run.']
  ]) {
    const answer = got(outs)
    assert.deepEqual([answer.exit, answer.headline], [exit, headline], outs.join())
  }
})

test('a run from one release on never speaks for the releases before it', () => {
  const run = finished([], choose(found(['3.0.0', '3.1.0', '4.0.0', '4.1.0']), 'newest', '4.1.0'))
  const all = finished([], choose(found(['3.0.0', '3.1.0', '4.0.0', '4.1.0']), 'newest', '3.1.0'))
  for (const r of [...run.rows, ...all.rows]) Object.assign(r, { state: 'ran', out: 'true' })
  assert.equal(result(run, END).headline, 'Healthy in every release we ran.')
  assert.deepEqual(result(all, END).lines, ['3.x: Healthy in every release we ran.', '4.x: Healthy in every release we ran.'])
})

test('we claim nothing about a newest release that could not run', () => {
  for (const outs of [['true', 'true', null], ['true', 'false', null], ['1', '1', null]]) {
    const answer = got(outs)
    assert.equal(answer.exit, 3, outs.join())
    assert.equal(answer.lines.at(-1), "1.0.2 is the newest release and it could not run. So we can't say for it.")
  }
  assert.equal(got([null, null]).exit, 3)
  assert.equal(got(['Stopped: TypeError: no', 'Stopped: TypeError: no']).exit, 3)
  assert.equal(got(['true', 'Stopped: TypeError: no']).exit, 3)
})

test('the bug, the answers and the next step', () => {
  const answer = got(['true', 'false', null, 'true'])
  assert.deepEqual(answer.bug, { since: '1.0.1', gone: '1.0.3', alive: false, sure: false })
  assert.deepEqual(answer.answers, [
    { from: '1.0.0', to: '1.0.0', count: 1, bug: false, output: 'true' },
    { from: '1.0.1', to: '1.0.1', count: 1, bug: true, output: 'false' },
    { from: '1.0.3', to: '1.0.3', count: 1, bug: false, output: 'true' }
  ])
  assert.deepEqual([answer.couldNotRun, answer.next], [[{ release: '1.0.2', why: 'no browser build' }], { kind: 'update', to: '1.0.3' }])
  assert.match(answer.link, /^https:\/\/issuetwin\.pages\.dev\/#see=life&way=changes&pkg=jar&major=1&code=m$/)
  assert.deepEqual(got(['1', '2']).bug, null)
})

test('nothing to compare is wrong input', () => {
  assert.deepEqual([got(['Nothing printed', 'Nothing printed']).exit, got(['Nothing printed']).headline], [2, 'Your code printed nothing.'])
  const bare = got(['Stopped: ReferenceError: pick is not defined'], { source: 'pick(1)' })
  assert.deepEqual([bare.exit, bare.headline], [2, 'pick is not defined.'])
  assert.equal(result(finished(['1']), { end: 'typo', msg: 'SyntaxError: Unexpected token' }).exit, 2)
})

test('a run that did not end, or did not come out the same twice, claims nothing', () => {
  const paused = result(finished(['true', 'false', 'false']), { end: 'paused', why: 'network', done: 2, again: false })
  assert.deepEqual([paused.end, paused.exit, paused.headline], ['paused', 3, 'The connection stopped after 2 of 3 releases. What you see is only that part.'])
  assert.deepEqual([paused.bug, paused.answers, paused.next, paused.link], [null, [], null, null])
  assert.deepEqual([got(['1', '2'], {}, { ...END, differs: true }).headline, got(['1'], {}, { ...END, unsure: 'later' }).exit], ['This code gives a different answer each time.', 3])
})

test('input the command can refuse without asking npm', async () => {
  for (const [input, headline] of [
    [{ pkg: 'not a name', code: 'm' }, 'That is not a package name. Leave out versions and paths.'],
    [{ pkg: 'jar', code: '  ' }, 'Paste your code first.'],
    [{ pkg: 'jar', code: "import x from 'lid'" }, 'This code also needs lid. We can run one package at a time.']
  ]) {
    const answer = await job(input)
    assert.deepEqual([answer.end, answer.exit, answer.headline], ['input', 2, headline])
  }
})

test('a major that npm took back is a plain answer and not a crash', () => {
  const run = finished(['1'])
  Object.assign(run.rows[0], { state: 'none', why: 'taken off npm', out: undefined })
  const answer = result(run, END)
  assert.deepEqual([answer.exit, answer.headline, answer.lines], [3, "This could not run in any release. So we don't know.", []])
})
