import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compareNames, usedNames } from '../js/names.js'

test('the names that are gone and the ones that are new', () => {
  assert.deepEqual(compareNames(['late', 'string', 'ZodEffects'], ['string', 'email']), { gone: ['late', 'ZodEffects'], added: ['email'] })
  assert.deepEqual(compareNames(['a'], ['a']), { gone: [], added: [] })
  assert.deepEqual(compareNames([], ['a']), { gone: [], added: ['a'] })
  // Names of things every object has are names like any other.
  assert.deepEqual(compareNames(['constructor', 'toString', '__proto__'], ['toString']), { gone: ['constructor', '__proto__'], added: [] })
})

const used = code => Object.fromEntries([...usedNames(code)].map(([spec, u]) => [spec, `${[...u.names].join(' ')}${u.whole ? ' *' : ''}`]))

test('only import lines say what you use', () => {
  assert.deepEqual(used("import {\n  ZodEffects,\n  late as soon,\n} from 'zod'\nz.oboe()"), { zod: 'ZodEffects late' })
  assert.deepEqual(used("import z, { late } from 'zod'"), { zod: 'default late *' })
  assert.deepEqual(used("import * as z from 'zod'\nimport uuid from 'uuid'\nimport 'polyfill'"), { zod: ' *', uuid: 'default *', polyfill: '' })
  assert.deepEqual(used("export { a, b as c } from 'x'\nexport * from 'y'\nimport type { T } from 'z'\nimport { type U, default as d } from 'w'"), { x: 'a b', y: ' *', z: 'T', w: 'U default *' })
  assert.deepEqual(used("const { a, b: c, d = 1 } = require('x')\nrequire('y').late()\nconst z = require('z')\nconst { e, ...rest } = await import('w')"), { x: 'a b d', y: 'late', z: ' *', w: 'e *' })
  assert.deepEqual(used("// import { a } from 'x'\n/* require('y') */\nconst n = 1"), {})
  assert.deepEqual(used("import { late } from 'zod/v4'"), { 'zod/v4': 'late' })
  assert.deepEqual(used(''), {})
})

test('a long run of spaces does not hold up the page', () => {
  const from = performance.now()
  usedNames(`import a${' '.repeat(5000)}`)
  assert.ok(performance.now() - from < 500)
})
