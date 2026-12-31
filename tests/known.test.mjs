import { test } from 'node:test'
import assert from 'node:assert/strict'
import { check } from '../js/known.js'

const releases = { '3.0.0': 'none', '4.17.15': 'bug', '4.17.16': 'bug', '4.17.17': 'ok', '4.17.20': 'ok' }
const entries = [{ id: 'l', pkg: 'lodash', reportFixed: { 4: '4.17.19' }, releases }]
const state = item => check([{ name: 'lodash', ...item }], entries)[0].state

test('an exact version', () => {
  assert.equal(state({ version: '4.17.16' }), 'lives')
  assert.equal(state({ version: '4.17.17' }), 'listed')
  assert.equal(state({ version: '4.17.20' }), 'healthy')
  assert.equal(state({ version: '3.0.0' }), 'unknown')
  assert.equal(state({ version: '99.0.0' }), 'notChecked')
  assert.equal(state({ version: '4.17.20-beta' }), 'notChecked')
})

test('a range', () => {
  assert.equal(state({ range: '^4.17.15' }), 'mayLive')
  assert.equal(state({ range: '<4.17.17' }), 'mayLive', 'some bug and some unknown')
  assert.equal(state({ range: '>=4.17.15 <4.17.17' }), 'lives')
  assert.equal(state({ range: '>=4.17.17 <4.17.19' }), 'listed')
  assert.equal(state({ range: '^4.17.20' }), 'healthy')
  assert.equal(state({ range: '^5' }), 'notChecked')
  assert.equal(state({ range: 'workspace:*' }), 'notChecked')
})

test('other packages are left out and odd names change nothing', () => {
  assert.deepEqual(check([{ name: '__proto__', version: '1.0.0' }, { name: 'constructor', version: '1.0.0' }], entries), [])
  assert.equal(state({ version: '__proto__' }), 'notChecked')
  assert.equal({}.name, undefined)
})

test('a range is healthy only when every release in it is', () => {
  const found = list => check([{ name: 'p', range: '^1' }], [{ id: 'p', pkg: 'p', reportFixed: { 1: '1.0.2' }, releases: list }])[0].state
  assert.equal(found({ '1.0.1': 'ok', '1.0.3': 'ok' }), 'listed')
  assert.equal(found({ '1.0.2': 'none', '1.0.3': 'ok' }), 'unknown')
  assert.equal(found({ '1.0.1': 'ok', '1.0.2': 'none', '1.0.3': 'ok' }), 'listed')
  assert.equal(found({ '1.0.2': 'ok', '1.0.3': 'ok' }), 'healthy')
})
