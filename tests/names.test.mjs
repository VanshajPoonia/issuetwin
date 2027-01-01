import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compareNames } from '../js/names.js'

test('the names that are gone and the ones that are new', () => {
  assert.deepEqual(compareNames(['late', 'string', 'ZodEffects'], ['string', 'email']), { gone: ['late', 'ZodEffects'], added: ['email'] })
  assert.deepEqual(compareNames(['a'], ['a']), { gone: [], added: [] })
  assert.deepEqual(compareNames([], ['a']), { gone: [], added: ['a'] })
  // Names of things every object has are names like any other.
  assert.deepEqual(compareNames(['constructor', 'toString', '__proto__'], ['toString']), { gone: ['constructor', '__proto__'], added: [] })
})
