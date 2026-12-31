import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { read } from '../js/lock.js'

const sample = name => read(readFileSync(new URL(`samples/${name}`, import.meta.url), 'utf8'))
const list = got => got.found.map(f => `${f.name}@${f.version ?? f.range}`).sort()

test('package.json gives ranges and resolves aliases', () => {
  const got = sample('package.json')
  assert.equal(got.kind, 'package.json')
  assert.deepEqual(list(got), ['@scope/tool@2.0.0', '__proto__@1.0.0', 'dayjs@1.5.20', 'local@workspace:*', 'lodash@^4.17.15', 'minimist@~1.2.0'])
})

test('package-lock.json, both shapes', () => {
  const got = sample('package-lock.json')
  assert.deepEqual(list(got), ['@scope/tool@2.0.0', 'lodash@4.17.15', 'lodash@4.17.21', 'minimist@1.2.0'])
  assert.equal(got.skipped, 1)
  const old = sample('package-lock-v1.json')
  assert.deepEqual(list(old), ['a@1.0.0', 'lodash@4.17.15', 'lodash@4.17.21', 'minimist@1.2.0'])
  assert.equal(old.skipped, 1)
})

test('yarn.lock, both shapes', () => {
  for (const name of ['yarn.lock', 'yarn-berry.lock']) {
    const got = sample(name)
    assert.equal(got.kind, 'yarn.lock', name)
    assert.deepEqual(list(got), ['@scope/tool@2.0.0', 'lodash@4.17.21', 'minimist@1.2.0'], name)
  }
})

test('pnpm-lock.yaml, three shapes', () => {
  for (const name of ['pnpm-lock.yaml', 'pnpm-lock-v5.yaml', 'pnpm-lock-v6.yaml']) {
    const got = sample(name)
    assert.equal(got.kind, 'pnpm-lock.yaml', name)
    assert.deepEqual(list(got), ['@scope/tool@2.0.0', 'lodash@4.17.15', 'minimist@1.2.0'], name)
  }
})

test('problems', () => {
  assert.deepEqual(read('  \n'), { problem: 'empty' })
  for (const text of ['hello', '[1,2]', '{"a":1}']) assert.deepEqual(read(text), { problem: 'unknown' }, text)
  for (const text of ['{"dependencies":{', '# yarn lockfile v1\n\nlodash@^4:\n', '# yarn lockfile v1\n\nlodash@^4:\n  version "4.17']) assert.deepEqual(read(text), { problem: 'broken' }, text)
  assert.deepEqual(read('x'.repeat(10e6 + 1)), { problem: 'tooBig' })
})

const found = text => list(read(text))

test('pnpm keys in either quotes and on a question mark line', () => {
  const lock = `lockfileVersion: '9.0'\npackages:\n  "@scope/tool@2.0.0":\n    resolution: {integrity: sha512-x}\n  ? "lodash@4.17.15(a@1.0.0)"\n  : resolution: {integrity: sha512-x}\nsnapshots:\n  ? '@scope/long@1.0.0(a@1.0.0)'\n  : dependencies:\n      a: 1.0.0\n  "minimist@1.2.0": {}\n`
  assert.deepEqual(found(lock), ['@scope/long@1.0.0', '@scope/tool@2.0.0', 'lodash@4.17.15', 'minimist@1.2.0'])
  assert.equal(read(lock).skipped, 0)
})

test('yarn keys on a question mark line, and workspaces are not packages', () => {
  const lock = `__metadata:\n  version: 8\n\n? "lodash@npm:^4.0.0, lodash@npm:^4.17.15"\n:\n  version: 4.17.15\n\n"sample@npm:*, sample@workspace:packages/a":\n  version: 0.0.0-use.local\n`
  assert.deepEqual(found(lock), ['lodash@4.17.15'])
  assert.equal(read(lock).skipped, 0)
})

test('bun and other files are not called broken', () => {
  const bun = '{\n  "lockfileVersion": 1,\n  "configVersion": 1,\n  "workspaces": {\n    "": { "name": "a", },\n  },\n}'
  for (const text of [bun, bun.replace('  "configVersion": 1,\n', ''), '#!/usr/bin/env bun\nbun-lockfile-format-v0\n\u0000', 'name = "x"']) assert.deepEqual(read(text), { problem: 'unknown' }, text)
})
