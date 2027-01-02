import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { pictures } from '../tools/pages.mjs'

const at = name => new URL(`../${name}`, import.meta.url)
const checked = JSON.parse(readFileSync(at('bugs/checked.json'), 'utf8'))
const REDO = 'Run npm run confirm and then npm run pictures.'

test('each bug page and the list have a picture of the data as it stands', () => {
  const wanted = pictures(checked).map(p => p.file)
  const found = existsSync(at('img/bugs')) ? readdirSync(at('img/bugs')).map(f => `img/bugs/${f}`) : []
  assert.deepEqual(found.sort(), wanted.sort(), REDO)
  for (const file of wanted) {
    const png = readFileSync(at(file))
    assert.deepEqual([png.toString('latin1', 1, 4), png.readUInt32BE(16), png.readUInt32BE(20)], ['PNG', 1200, 630], file)
  }
})

test('changed data asks for a new picture', () => {
  const bug = { id: 'jar', pkg: 'jar', title: 't', want: 'true', line: 'm()', source: 'https://example.org/', reportFixed: {}, checkedOn: '2027-01-02', releases: { '1.0.0': 'bug', '1.0.1': 'ok' } }
  const named = changed => pictures([{ ...bug, ...changed }])[1].file
  assert.notEqual(named({ releases: { '1.0.0': 'bug', '1.0.1': 'none' } }), named())
  assert.notEqual(named({ line: 'm(1)' }), named())
  assert.equal(named({ checkedOn: '2030-01-01' }), named(), 'the date of the check is not in the picture')
})

test('every checked bug has the dates of its releases', () => {
  for (const bug of checked) assert.ok(Object.keys(bug.dates ?? {}).length, `${bug.id}. ${REDO}`)
})
