import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { confirm } from '../tools/confirm.mjs'

const entry = { id: 'jar', pkg: 'jar', title: 't', want: 'true', line: 'm()', source: 'https://example.org/', reportFixed: {} }
const ran = { end: 'done', agrees: true, releases: { '1.0.0': 'ok', '1.0.1': 'bug' }, dates: { '1.0.0': '2020-01-01T00:00:00Z', '1.0.1': '2020-02-10T00:00:00Z' } }

// found is what the page measured.
async function run(found, { old, list = entry } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'issuetwin-')), said = []
  const paths = { list: join(dir, 'list.json'), out: join(dir, 'checked.json') }
  writeFileSync(paths.list, JSON.stringify([list]))
  if (old) writeFileSync(paths.out, JSON.stringify([old]))
  try {
    const ok = await confirm({ page: { evaluate: async () => found }, ...paths, log: line => said.push(line) })
    let text = ''
    try { text = readFileSync(paths.out, 'utf8') } catch (e) { if (e.code !== 'ENOENT') throw e }
    return { ok, said, text, checked: text && JSON.parse(text) }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('confirm writes the date of each release, each map on one line', async () => {
  const { ok, checked, text } = await run(ran)
  assert.equal(ok, true)
  assert.deepEqual(checked[0].dates, ran.dates)
  assert.match(text, /\n +"dates": \{ "1\.0\.0": "2020-01-01T00:00:00Z", "1\.0\.1": "2020-02-10T00:00:00Z" \}/)
})

const old = { ...entry, checkedOn: '2020-03-01', releases: ran.releases, dates: ran.dates }

test('a package taken off npm keeps its old answers and says so', async () => {
  const { ok, checked, said } = await run({ off: true }, { old })
  assert.equal(ok, true)
  assert.deepEqual(checked, [{ ...old, offNpm: true }])
  assert.ok(said.includes('jar: npm has no jar now. The old answers stay.'), said.join('\n'))
})

test('a package taken off npm has no answers to keep for a new or a changed bug', async () => {
  for (const options of [{}, { old, list: { ...entry, line: 'm(1)' } }]) {
    const { ok, said } = await run({ off: true }, options)
    assert.equal(ok, false)
    assert.equal(said.at(-1), 'jar: npm has no jar and there is no old answer to keep. Nothing was written.')
  }
})

test('a package that is back on npm loses the mark', async () => {
  const { checked } = await run(ran, { old: { ...old, offNpm: true } })
  assert.equal('offNpm' in checked[0], false)
})

test('an old answer that changed stops the run and leaves the file alone', async () => {
  const before = { ...old, releases: { '1.0.0': 'bug', '1.0.1': 'bug' } }
  const { ok, checked, said } = await run(ran, { old: before })
  assert.deepEqual([ok, checked], [false, [before]])
  assert.ok(said.includes('jar 1.0.0: was bug, is ok'), said.join('\n'))
})
