import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { testFile } from '../js/testfile.js'

const DOT = "import { pick } from 'lodash'\n\nconst row = { 'a.b': 1, a: { b: 2 } }\npick(row, 'a.b')['a.b'] === 1"
const make = (source, more) => testFile({ pkg: 'lodash', source, good: '4.16.6', bad: '4.17.0', ...more })

test('the imports stay on top and the last line is what must be true', () => {
  assert.equal(make(DOT), `// Passes in 4.16.6 and fails in 4.17.0, as IssueTwin ran it in a browser.
import test from 'node:test'
import assert from 'node:assert/strict'
import { pick } from 'lodash'

test('lodash', async () => {
  const row = { 'a.b': 1, a: { b: 2 } }
  assert.equal(await (pick(row, 'a.b')['a.b'] === 1), true)
})
`)
})

test('a release that is not known is not named', () => {
  assert.match(make(DOT, { good: undefined }), /^\/\/ Fails in 4\.17\.0, as IssueTwin ran it in a browser\.\n/)
  assert.match(make(DOT, { good: undefined, bad: undefined }), /^import test from 'node:test'\n/)
})

test('a semicolon and a comment at the end stay out of the check', () => {
  for (const end of ['pick(1) === 1;', "pick(1) === 1; // it's fine", 'pick(1) === 1 // true\n\n// done']) {
    assert.match(make(`import { pick } from 'lodash'\n${end}`), /\n {2}assert\.equal\(await \(pick\(1\) === 1\), true\)\n/, end)
  }
  assert.match(make("import { pick } from 'lodash'\npick('//;') === 1;"), /assert\.equal\(await \(pick\('\/\/;'\) === 1\), true\)/)
})

test('no file when the last line does not stand alone', () => {
  const head = "import { pick } from 'lodash'\n"
  for (const end of [
    '  pick() === 1', '[1].every(pick)\n)', '}', 'const a = pick()', 'console.log(pick() === 1)', 'if (pick()) ok()',
    'pick()\n.then(x => x)', 'pick() ===\n1', 'pick(\n1)', 'a(); pick() === 1', "!/\\/\\//.test(pick('a'))", 'pick().then(v => console.log(v))', ''
  ]) assert.equal(make(head + end), null, JSON.stringify(end))
})

test('no file without an import of the package', () => {
  for (const source of ['m() === 1', "const _ = require('lodash')\n_.a() === 1", "import x from 'dayjs'\nx() === 1", "// import { pick } from 'lodash'\npick() === 1", "import { assert } from 'lodash'\nassert() === 1", "import test from 'lodash'\ntest() === 1"]) {
    assert.equal(make(source), null, source)
  }
})

test('parts, many lines of one import, await and text with new lines stay as they are', () => {
  const made = make("import {\n  pick,\n} from 'lodash'\nimport lid from 'lodash/fp'\nexport const a = `x\ny`\nawait pick(a, lid) === 'x\\ny'")
  assert.match(made, /\nimport \{\n {2}pick,\n\} from 'lodash'\nimport lid from 'lodash\/fp'\n/)
  assert.match(made, /test\('lodash', async \(\) => \{\nconst a = `x\ny`\nassert\.equal\(await \(await pick\(a, lid\) === 'x\\ny'\), true\)\n\}\)\n$/)
})

// The one run in Node: a package made here, so no release of anything is installed.
test('the file runs in Node, passes when true and fails when false', () => {
  const home = mkdtempSync(join(tmpdir(), 'issuetwin-test-'))
  try {
    mkdirSync(join(home, 'node_modules', 'jar'), { recursive: true })
    writeFileSync(join(home, 'node_modules', 'jar', 'package.json'), '{"type":"module","exports":"./i.js"}')
    writeFileSync(join(home, 'node_modules', 'jar', 'i.js'), 'export default n => n\nexport const later = async n => n === 1')
    // Without this the inner node thinks it is part of the outer run.
    const { NODE_TEST_CONTEXT, ...env } = process.env
    for (const [line, status] of [['jar(n) === 1', 0], ['jar(n) === 2', 1], ['later(n)', 0], ['later(2)', 1], ['jar(2), jar(1) === 1', 0]]) {
      const file = testFile({ pkg: 'jar', source: `import jar, { later } from 'jar'\nconst n = 1\n${line} // here`, good: '1.0.0', bad: '1.0.1' })
      writeFileSync(join(home, 'a.test.mjs'), file ?? '')
      const run = spawnSync(process.execPath, ['--test', 'a.test.mjs'], { cwd: home, encoding: 'utf8', env })
      assert.deepEqual([run.status, /tests 1\b/.test(run.stdout)], [status, true], run.stdout + run.stderr)
    }
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})
