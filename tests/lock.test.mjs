import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { read, direct } from '../js/lock.js'

const file = name => readFileSync(new URL(`samples/${name}`, import.meta.url), 'utf8')
const sample = name => read(file(name))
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

const deps = got => got.deps.map(d => `${d.as === d.name ? d.name : `${d.as}=${d.name}`} ${d.range} ${d.version || '?'}${d.ask ? '' : ' no'}`)
const MANIFEST = file('package.json')
const mine = (lodash, tool = '2.0.0', minimist = '1.2.0') => [`lodash ^4.17.15 ${lodash}`, `aliased=minimist ~1.2.0 ${minimist}`, 'local workspace:* ? no', '__proto__ 1.0.0 1.0.0 no', `@scope/tool 2.0.0 ${tool}`, 'dayjs 1.5.20 1.5.20']

test('package.json: every dependency is yours, and a pinned one is what you have', () => {
  assert.deepEqual(deps(direct(MANIFEST)), mine('?', '2.0.0', '?'))
})

test('package-lock.json 3: your packages stand in packages[""]', () => {
  assert.deepEqual(deps(direct(file('package-lock.json'))), ['lodash ^4.17.15 4.17.15'])
})

test('package-lock.json 1, yarn and pnpm need a package.json too', () => {
  for (const name of ['package-lock-v1.json', 'yarn.lock', 'yarn-berry.lock', 'pnpm-lock.yaml', 'pnpm-lock-v5.yaml', 'pnpm-lock-v6.yaml']) {
    assert.deepEqual(direct(file(name)), { problem: 'manifest' }, name)
  }
})

test('with a package.json the lockfile says what you have', () => {
  // What a lockfile doesn't hold may be your own, so it is not sent.
  const own = (have, ...missing) => mine(have).map(line => missing.some(name => line.startsWith(name)) ? `${line} no` : line)
  assert.deepEqual(deps(direct(file('package-lock-v1.json'), MANIFEST)), own('4.17.15', '@scope', 'dayjs'))
  for (const name of ['yarn.lock', 'yarn-berry.lock']) assert.deepEqual(deps(direct(file(name), MANIFEST)), own('4.17.21', 'dayjs'), name)
  for (const name of ['pnpm-lock.yaml', 'pnpm-lock-v5.yaml', 'pnpm-lock-v6.yaml']) assert.deepEqual(deps(direct(file(name), MANIFEST)), own('4.17.15', 'dayjs'), name)
})

const manifest = dependencies => JSON.stringify({ dependencies })

test('two locked versions: the one your range points at', () => {
  const yarn = '# yarn lockfile v1\n\nlodash@^3.0.0:\n  version "3.10.1"\n\nlodash@^4.0.0, lodash@^4.17.15:\n  version "4.17.21"\n\nlodash@~4.1.0:\n  version "4.1.0"\n'
  assert.deepEqual(deps(direct(yarn, manifest({ lodash: '~4.1.0' }))), ['lodash ~4.1.0 4.1.0'])
  // No line of the lockfile asks for this range and two versions fit it, so we don't guess.
  assert.deepEqual(deps(direct(yarn, manifest({ lodash: '>=3' }))), ['lodash >=3 ?'])
  const pnpm = "lockfileVersion: '9.0'\nimporters:\n  .:\n    dependencies:\n      lodash:\n        specifier: ^4.0.0\n        version: 4.1.0\n      aliased:\n        specifier: npm:minimist@^1\n        version: minimist@1.2.0\n      own:\n        specifier: ^1.0.0\n        version: link:../own\n      peer:\n        specifier: ^2.0.0\n        version: 2.5.0(react@18.2.0)\n  packages/b:\n    dependencies:\n      lodash:\n        specifier: ^4.0.0\n        version: 4.17.21\npackages:\n  lodash@4.1.0: {}\n  lodash@4.17.21: {}\n"
  assert.deepEqual(deps(direct(pnpm, manifest({ lodash: '^4.0.0', aliased: 'npm:minimist@^1', own: '^1.0.0', peer: '^2.0.0' }))), ['lodash ^4.0.0 4.1.0', 'aliased=minimist ^1 1.2.0', 'own ^1.0.0 ? no', 'peer ^2.0.0 2.5.0'])
})

test('names that are not from npm are never asked for', () => {
  const specs = { a: 'file:../a', b: 'git+ssh://git@github.com/x/y.git', c: 'user/repo', d: 'https://example.org/d.tgz', e: 'link:../e', f: 'latest', g: 'catalog:', h: '../h', i: '*', j: 'github:x/y' }
  assert.deepEqual(direct(manifest(specs)).deps.filter(d => d.ask).map(d => d.name), ['i'])
  const linked = JSON.stringify({ lockfileVersion: 3, packages: { '': { dependencies: { own: '*', tagged: 'latest', fromgit: '^1.0.0' } }, 'node_modules/own': { resolved: 'packages/own', link: true }, 'node_modules/tagged': { version: '2.0.0' }, 'node_modules/fromgit': { version: '1.0.0', resolved: 'git+ssh://git@github.com/a/b.git#12' }, 'packages/own': { version: '1.0.0' } } })
  assert.deepEqual(deps(direct(linked)), ['own * ? no', 'tagged latest 2.0.0', 'fromgit ^1.0.0 ? no'])
})

test('a workspace that yarn leaves out of its lockfile is not asked for', () => {
  const yarn = '# yarn lockfile v1\n\nlodash@^4.17.15:\n  version "4.17.21"\n'
  assert.deepEqual(deps(direct(yarn, manifest({ lodash: '^4.17.15', '@me/secret': '^1.0.0' }))), ['lodash ^4.17.15 4.17.21', '@me/secret ^1.0.0 ? no'])
})

test('npm: with only a version keeps the name', () => {
  assert.deepEqual(deps(direct(manifest({ lodash: 'npm:4.17.21', dayjs: 'npm:^1.5.0' }))), ['lodash 4.17.21 4.17.21', 'dayjs ^1.5.0 ?'])
})

test('one name twice is one row, and a file that is not a package.json says so', () => {
  assert.equal(direct(JSON.stringify({ dependencies: { a: '^1.0.0' }, devDependencies: { a: '^2.0.0' } })).deps.length, 1)
  assert.deepEqual(direct(file('yarn.lock'), file('package-lock.json')), { problem: 'notManifest' })
  assert.deepEqual(direct(file('yarn.lock'), 'hello'), { problem: 'notManifest' })
  assert.deepEqual(direct(file('yarn.lock'), '{"dependencies":'), { problem: 'broken' })
  assert.deepEqual(direct('hello'), { problem: 'unknown' })
  assert.deepEqual(direct(''), { problem: 'empty' })
})

test('your own workspace package in a yarn file is never asked for', () => {
  const yarn = '__metadata:\n  version: 8\n\n"own@npm:*, own@workspace:packages/own":\n  version: 0.0.0-use.local\n\n"lodash@npm:^4.0.0":\n  version: 4.17.21\n'
  assert.deepEqual(deps(direct(yarn, manifest({ own: '*', lodash: '^4.0.0' }))), ['own * ? no', 'lodash ^4.0.0 4.17.21'])
})
