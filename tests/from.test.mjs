import { test } from 'node:test'
import assert from 'node:assert/strict'
import { watch, restore, current } from '../js/from.js'

// A text field and a list as far as watch() looks at them.
function fields(value, picked) {
  const on = {}, area = { value, selectionStart: 0, selectionEnd: 0, addEventListener: (type, run) => { on[type] = run } }
  const releases = { value: picked }
  watch(area, releases)
  return { releases, type(next, whole) { area.selectionEnd = whole ? area.value.length : 0; on.beforeinput(); area.value = next; on.input() } }
}

test('new code drops the issue and the line its day had picked', () => {
  restore({ number: 91, line: '1' })
  const { releases, type } = fields('old()', '1')
  type('old() ', false)
  assert.deepEqual([current()?.number, releases.value], [91, '1'], 'typing keeps both')
  type('other()', true)
  assert.deepEqual([current(), releases.value], [null, 'newest'])
})

test('releases that somebody chose stay', () => {
  for (const [line, chosen] of [['1', 'all'], [null, '1']]) {
    restore({ number: 91, line })
    const { releases, type } = fields('old()', chosen)
    type('', false)
    assert.deepEqual([current(), releases.value], [null, chosen], chosen)
  }
})
