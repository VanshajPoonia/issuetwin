// The right side before the first run: real answers from our checked file, never the visitor's own.
import { shown as bugList } from './project.js'
import { EXAMPLE } from './update.js'
import { compare, parse } from './versions.js'
import { SAMPLE, PROJECT, KEY, lifeWords, updateWords } from './words.js'
import { el, jar, jarList } from './ui.js'

const put = (id, ...nodes) => document.getElementById(id).replaceChildren(...nodes)
const label = text => el('h2', {}, text)

function life(bug) {
  const rows = Object.keys(bug.releases).filter(v => parse(v).nums[0] === 4).sort(compare).map(v => ({ v, state: bug.releases[v] }))
  const { headline } = lifeWords({ groups: [{ major: 4, rows }], newest: 4, left: 0, want: bug.want, seconds: 0 })
  put('lifeSample', label(SAMPLE.life), el('p', { className: 'told' }, headline), el('p', { className: 'key' }, KEY), jarList(rows.map(jar)), el('p', { className: 'key' }, PROJECT.checkedOn(bug.checkedOn)))
}

// tests/browser/live.mjs runs this very update, so the two jars stay true.
function update() {
  const rows = [{ v: EXAMPLE.from, state: 'ok' }, { v: EXAMPLE.to, state: 'bug' }]
  const { lines } = updateWords({ lines: [{ rows }], ran: 2, left: 0, seconds: 0 })
  put('updateSample', label(SAMPLE.update(EXAMPLE.from, EXAMPLE.to)), el('p', { className: 'told' }, lines[0]), el('pre', {}, EXAMPLE.codes[0]), jarList(rows.map(jar)))
}

function project(bugs) {
  const item = bug => {
    const states = Object.values(bug.releases)
    return el('li', {}, el('strong', {}, bug.title), el('p', {}, bug.pkg), el('p', {}, SAMPLE.seen(states.filter(s => s === 'bug').length, states.filter(s => s !== 'none').length)))
  }
  put('projectList', PROJECT.holds(bugs))
  put('projectSample', label(SAMPLE.project(bugs.length)), el('ul', { className: 'cards' }, ...bugs.slice(0, 5).map(item)), el('a', { className: 'by', href: 'bugs/' }, SAMPLE.all))
}

export async function showSamples() {
  update()
  let bugs
  try {
    bugs = await bugList()
  } catch {
    return // the page works without the example, and My project says so itself
  }
  life(bugs.find(b => b.id === 'lodash-zipobjectdeep'))
  project(bugs)
}
