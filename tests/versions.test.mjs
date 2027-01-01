import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stable, parse, compare, inRange, newest } from '../js/versions.js'

test('stable and parse', () => {
  assert.ok(stable('1.2.3'))
  for (const v of ['1.2.3-beta.1', '1.2', '01x', '1.2.3+build']) assert.ok(!stable(v), v)
  assert.deepEqual(parse('v1.2.3-rc.1'), { nums: [1, 2, 3], pre: 'rc.1' })
  assert.equal(parse('latest'), null)
})

test('order is by number with a prerelease before its release', () => {
  const sorted = ['1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-alpha.beta', '1.0.0-beta.2', '1.0.0-beta.11', '1.0.0-rc.1', '1.0.0', '1.0.9', '1.0.10', '2.0.0']
  assert.deepEqual([...sorted].reverse().sort(compare), sorted)
})

// range, versions inside, versions outside
const RANGES = [
  ['1.2.3', '1.2.3', '1.2.4'], ['=1.2.3', '1.2.3', '1.2.2'], ['v1.2.3', '1.2.3', '1.3.0'],
  ['^1.2.3', '1.2.3 1.9.0', '1.2.2 2.0.0'], ['^0.2.3', '0.2.3 0.2.9', '0.3.0 0.2.2'],
  ['^0.0.3', '0.0.3', '0.0.4 0.0.2'], ['^0.0', '0.0.9', '0.1.0'], ['^0', '0.9.9', '1.0.0'], ['^1.x', '1.0.0 1.5.0', '2.0.0'],
  ['~1.2', '1.2.0 1.2.9', '1.3.0 1.1.9'], ['~1.2.3', '1.2.3', '1.2.2 1.3.0'], ['~1', '1.9.9', '2.0.0'], ['~>1.2.3', '1.2.4', '1.3.0'],
  ['1.x', '1.0.0 1.99.0', '0.9.0 2.0.0'], ['1.2.x', '1.2.5', '1.3.0'], ['1.*', '1.4.0', '2.0.0'], ['1', '1.4.0', '2.0.0'], ['1.2', '1.2.7', '1.3.0'],
  ['*', '0.0.1 9.9.9', ''], ['x', '1.0.0', ''], ['', '1.0.0', ''],
  ['>1.2.3', '1.2.4', '1.2.3'], ['>1.2', '1.3.0', '1.2.9'], ['>=1.2.3', '1.2.3', '1.2.2'], ['<2', '1.9.9', '2.0.0'], ['<=2', '2.9.9', '3.0.0'], ['<=1.2.3', '1.2.3', '1.2.4'],
  ['>=1 <2', '1.0.0 1.9.9', '0.9.9 2.0.0'], ['>= 1.2.0 < 1.3.0', '1.2.5', '1.3.0'],
  ['1.2 - 2', '1.2.0 2.9.9', '1.1.9 3.0.0'], ['1.2.3 - 2.3.4', '1.2.3 2.3.4', '2.3.5'],
  ['^1 || ^2', '1.0.0 2.5.0', '3.0.0'], ['1.0.0 || >=3', '1.0.0 3.1.0', '2.0.0'],
  ['>=1.0.0-beta', '1.0.0', '0.9.0'], ['^1.2.3-beta', '1.2.3', '2.0.0'], ['1.2.3-beta', '', '1.2.3']
]

test('ranges', () => {
  assert.ok(RANGES.length >= 25)
  for (const [range, inside, outside] of RANGES) {
    for (const v of inside.split(' ').filter(Boolean)) assert.equal(inRange(v, range), true, `${v} in ${range}`)
    for (const v of outside.split(' ').filter(Boolean)) assert.equal(inRange(v, range), false, `${v} not in ${range}`)
  }
})

test('a range we cannot read is null', () => {
  for (const range of ['workspace:*', 'git+https://github.com/a/b.git', 'file:../x', 'link:../x', 'http://x/y.tgz', 'https://x/y.tgz', 'latest', 'next', 'user/repo', 'npm:other@1', '^1 || latest']) assert.equal(inRange('1.0.0', range), null, range)
})

test('only stable versions fit', () => {
  assert.equal(inRange('1.0.0-beta', '*'), false)
})

test('the newest one is the latest tag, or the highest when you are past the tag', () => {
  const rows = ['1.0.0', '2.0.0', '3.0.0'].map(v => ({ v }))
  assert.equal(newest({ rows, latest: '2.0.0' }, '1.0.0'), '2.0.0')
  assert.equal(newest({ rows, latest: '2.0.0' }, '2.0.0'), '2.0.0')
  assert.equal(newest({ rows, latest: '2.0.0' }, '2.5.0'), '3.0.0')
  assert.equal(newest({ rows, latest: null }, '1.0.0'), '3.0.0')
  // A release taken off npm is not offered.
  assert.equal(newest({ rows: [...rows, { v: '4.0.0', gone: true }], latest: null }, '1.0.0'), '3.0.0')
})
