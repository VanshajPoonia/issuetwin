import { test } from 'node:test'
import assert from 'node:assert/strict'
import { prepare, goodName } from '../js/imports.js'

const code = (source, pkg = 'dayjs') => prepare(source, pkg).code

test('each import form becomes constants', () => {
  assert.match(code(`import x from 'dayjs'`), /const x = m;/)
  assert.match(code(`import { a as b, c } from "dayjs";`), /const \{ a: b, c ?\} = __all;/)
  assert.match(code(`import * as x from 'dayjs'`), /const x = __all;/)
  assert.match(code(`import x, { a } from 'dayjs'`), /const x = m; const \{ a ?\} = __all;/)
  assert.match(code(`import x, * as y from 'dayjs'`), /const x = m; const y = __all;/)
  assert.equal(code(`import type { A } from 'dayjs'\nm()`).trim(), 'm()')
  assert.match(code(`import { type A, b } from 'dayjs'`), /const \{ b ?\} = __all;/)
})

test('require of the chosen package stays', () => {
  assert.match(code(`const d = require('dayjs')\nd()`), /require\('dayjs'\)/)
})

test('a commented import is not an import', () => {
  assert.ok(code(`// import a from 'other'\n/* require('other') */\nm()`))
})

test('refusals', () => {
  assert.deepEqual(prepare(`import utc from 'dayjs/plugin/utc'`, 'dayjs'), { problem: 'part', what: 'dayjs/plugin/utc' })
  assert.deepEqual(prepare(`const a = require('assert')`, 'dayjs'), { problem: 'other', what: 'assert' })
  assert.deepEqual(prepare(`await import('dayjs')`, 'dayjs'), { problem: 'dynamic', what: 'import()' })
})

test('export words are dropped', () => {
  assert.equal(code(`export default m\nexport const a = 1`).trim(), 'm\nconst a = 1')
})

test('package names', () => {
  for (const name of ['lodash', '@scope/name', 'date-fns', 'lodash.get']) assert.ok(goodName(name), name)
  for (const name of ['', 'a/b', 'lodash@4', '../x', '.x', 'a b', 'x'.repeat(215)]) assert.ok(!goodName(name), name)
})

test('an import named m makes no second m', () => {
  for (const source of [`import m from 'dayjs'\nm()`, `import m, { a } from 'dayjs'\nm(a)`]) assert.doesNotMatch(code(source), /const m\b/, source)
  assert.match(code(`import * as m from 'dayjs'`), /const m = __all;/)
})

test('the one line field takes a semicolon but no import', () => {
  const line = source => prepare(source, 'dayjs', true)
  for (const [from, to] of [['m() === 1;', 'm() === 1'], ['m() === 1;; ', 'm() === 1'], ['m() === 1; // why', 'm() === 1// why'], [`m() === 'a;//b'`, `m() === 'a;//b'`], [`m(';')`, `m(';')`]]) assert.equal(line(from).code.trim(), to, from)
  for (const source of [`import m from 'dayjs'; m()`, `import { a } from 'dayjs'`, `import 'dayjs'`]) assert.deepEqual(line(source), { problem: 'line' }, source)
  assert.equal(line(`import x from 'other'`).problem, 'other')
  assert.equal(code('m();'), '\nm();', 'code keeps its semicolons')
})
