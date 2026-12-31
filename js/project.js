// Part 3: a lockfile or package.json against our small bug file. The text never leaves the page.
import { read } from './lock.js'
import { check } from './known.js'
import { parse } from './versions.js'
import * as words from './words.js'
import { el, grow, reveal } from './ui.js'
import { fill } from './life.js'

const ORDER = ['lives', 'mayLive', 'listed', 'unknown', 'notChecked', 'healthy']
const $ = id => document.getElementById(id)
const form = $('projectForm'), text = $('projectText'), file = $('projectFile')
const say = $('projectSay'), body = $('projectBody')
let list = null

// Our own file is fetched when the section opens, so a paste makes no request.
export function shown() {
  list ??= fetch('bugs/checked.json').then(r => r.ok ? r.json() : Promise.reject(Error(`bug list ${r.status}`)))
  list.catch(() => { list = null })
  return list
}

export const stop = () => {}

function runHere({ entry, version }) {
  fill({ pkg: entry.pkg, major: version ? String(parse(version).nums[0]) : 'newest', code: entry.line, want: entry.want })
  location.hash = '#see=life'
}

function card(hit) {
  const button = el('button', { type: 'button', className: 'quiet' }, words.PROJECT.here)
  button.onclick = () => runHere(hit)
  return el('li', {},
    el('p', {}, el('strong', {}, hit.entry.title)),
    el('p', {}, `${hit.name} ${hit.version ?? hit.range}`),
    el('p', {}, words.PROJECT.states[hit.state]),
    el('div', { className: 'row' }, el('a', { href: hit.entry.source, rel: 'noreferrer', target: '_blank' }, words.PROJECT.report), button, el('span', {}, words.PROJECT.checkedOn(hit.entry.checkedOn))))
}

function tell(problem) {
  body.replaceChildren()
  say.textContent = words.PROJECT.problems[problem]
}

form.addEventListener('submit', async e => {
  e.preventDefault()
  const found = read(text.value)
  if (found.problem) return tell(found.problem)
  let entries
  try {
    entries = await shown()
  } catch {
    say.textContent = words.PROJECT.noList
    return
  }
  const hits = check(found.found, entries).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state))
  const said = words.projectWords({ found: found.found, hits, bugs: entries.length, skipped: found.skipped })
  say.textContent = said.headline
  body.replaceChildren(...[...said.facts.map(f => el('p', {}, f)), hits.length ? el('ul', { className: 'cards' }, ...hits.map(card)) : null].filter(Boolean))
  reveal(say)
})

text.addEventListener('input', () => {
  grow(text)
  say.textContent = ''
  body.replaceChildren()
})

$('projectChoose').onclick = () => file.click()
file.onchange = async () => {
  const [chosen] = file.files
  file.value = ''
  if (!chosen) return
  // A file far over the limit is not even opened.
  if (chosen.size > 10e6) return tell('tooBig')
  text.value = await chosen.text()
  body.replaceChildren()
  say.textContent = ''
}
