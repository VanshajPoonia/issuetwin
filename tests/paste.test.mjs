import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readPaste, best, packages, owner, packageName, fenced } from '../js/paste.js'

const T = '```'

test('plain code stays as it is and names its packages', () => {
  const code = "import { a } from 'lodash/fp'\nimport '@scope/pkg/style.css'\nconst fs = require('fs')\nconst x = require('./x')"
  assert.deepEqual(readPaste(`\uFEFF${code}\n`), { pieces: [{ code, pkgs: ['lodash', '@scope/pkg'] }] })
})

test('an issue gives its pieces of code, never its shell or its output', () => {
  const text = `Hi\n\n${T}sh\nnpm i zod\n${T}\n\n${T}js\nconst z = require('zod')\n${T}\n\n${T}json\n{}\n${T}\n\n~~~ts\nz.string()\n~~~\n`
  assert.deepEqual(readPaste(text).pieces.map(p => p.code), ["const z = require('zod')", 'z.string()'])
  assert.deepEqual(readPaste(`no code\n${T}bash\nls\n${T}`), { problem: 'noCode' })
  assert.equal(readPaste(`${T}js\ncut off`).pieces[0].code, 'cut off', 'a fence that never ends')
  assert.equal(readPaste(`${T}${T}js\na ${T} b\n${T}${T}`).pieces[0].code, `a ${T} b`, 'a longer fence holds a shorter one')
})

test('addresses', () => {
  const issue = { issue: { owner: 'colinhacks', repo: 'zod', number: 91 } }
  for (const text of ['https://github.com/colinhacks/zod/issues/91', 'github.com/colinhacks/zod/issues/91#issuecomment-1', ' https://www.github.com/colinhacks/zod/issues/91?x=1 ']) assert.deepEqual(readPaste(text), issue, text)
  assert.deepEqual(readPaste('https://www.npmjs.com/package/@scope/name/v/1.2.3'), { pkg: '@scope/name' })
  for (const text of ['https://github.com/a/b/pull/3', 'https://example.org/']) assert.deepEqual(readPaste(text), { problem: 'address' }, text)
  assert.deepEqual(readPaste('  '), { problem: 'empty' })
  assert.deepEqual(readPaste('x'.repeat(200001)), { problem: 'tooBig' })
})

test('which piece and which package', () => {
  const pieces = [{ code: 'aaaa', pkgs: [] }, { code: 'b', pkgs: ['zod'] }]
  assert.deepEqual([best(pieces, null), best(pieces, 'zod'), best(pieces, 'qs'), best([pieces[0]], null)], [1, 1, 0, 0])
  assert.deepEqual(packages("// import a from 'old'\n/* require('older') */\nimport b from \"new\""), ['new'])
  assert.deepEqual(['dayjs/plugin/utc', '@a/b/c', './x', 'node:fs', 'fs/promises', '#in', '__proto__'].map(owner), ['dayjs', '@a/b', null, null, null, null, null])
  const typed = { 'lodash@4.17.15': 'lodash', ' lodash ': 'lodash', 'https://www.npmjs.com/package/lodash': 'lodash', 'react-dom/server': 'react-dom', '@a/b@1.0.0': '@a/b', JSONStream: 'JSONStream', 'left pad': 'left pad' }
  for (const [from, to] of Object.entries(typed)) assert.equal(packageName(from), to, from)
})

test('an issue address takes only names that can stand in an address', () => {
  assert.deepEqual(readPaste('github.com/colinhacks/zod/issues/91#issuecomment-1').issue, { owner: 'colinhacks', repo: 'zod', number: 91 })
  for (const bad of ['github.com/a/../issues/1', `github.com/a/b/issues/${'9'.repeat(11)}`]) assert.equal(readPaste(`https://${bad}`).issue, undefined, bad)
})

test('only fenced code of an issue body is code', () => {
  assert.deepEqual(fenced('It just broke.\nimport x from "y"'), [])
  assert.deepEqual(fenced('a\n```js\nimport jar from "jar"\n```\nb'), [{ code: 'import jar from "jar"', pkgs: ['jar'] }])
})

test('code in a part GitHub does not show is not read', () => {
  const block = name => `\`\`\`js\nimport ${name} from "${name}"\n\`\`\``, names = text => fenced(text).flatMap(f => f.pkgs)
  for (const hidden of [`<!--\n${block('no')}\n-->`, `- <!-- a\n  ${block('no').replaceAll('\n', '\n  ')}\n  -->`, `> 1. <!--\n${block('no')}\n\nb -->`]) {
    assert.deepEqual(names(`${hidden}\n${block('yes')}`), ['yes'], hidden)
  }
  assert.deepEqual(names(`${block('yes')}\n<!--\n${block('no')}`), ['yes'])
  assert.deepEqual(names(`<!-- one line -->\n${block('yes')}\nUse \`<!--\` here.\n${block('too')}`), ['yes', 'too'])
  assert.equal(fenced('```js\nm("<!--")\nm()\n```')[0].code, 'm("<!--")\nm()')
})
