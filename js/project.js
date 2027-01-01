// My project: what updating breaks. The files never leave the page and npm is asked for names only after the press.
import { read, direct } from './lock.js'
import { check } from './known.js'
import { load } from './registry.js'
import { compare, inRange, newest, parse } from './versions.js'
import { names, compareNames, usedNames } from './names.js'
import * as words from './words.js'
import { el, arrange, reveal, mainButton } from './ui.js'
import { fill } from './life.js'
import { fill as fillUpdate } from './update.js'

const MOST = 60, ORDER = ['lives', 'mayLive', 'listed', 'unknown', 'notChecked', 'healthy']
const RANK = { gone: 0, stuck: 2, bare: 2, unfit: 2, missing: 2, ahead: 2, npm: 2, same: 3, newest: 4, wait: 5 }
const { PACKAGES } = words
const $ = id => document.getElementById(id)
const section = $('project'), form = $('projectForm'), text = $('projectText'), manifest = $('projectManifest'), file = $('projectFile')
const say = $('projectSay'), body = $('projectBody'), list = $('projectRows'), deep = $('projectDeep'), close = $('projectClose'), need = $('projectNeed'), asking = $('projectAsk')
const use = $('projectUse'), code = $('projectCode'), noImport = $('projectNoImport')
// Names the person took out. They stay out until they are pressed again.
const leftOut = new Set(), chips = new Map()
let bugs = null, job = null, target = text, drawn = []

// Our own file is fetched when the section opens, so a paste makes no request.
export function shown() {
  bugs ??= fetch('bugs/checked.json').then(r => r.ok ? r.json() : Promise.reject(Error(`bug list ${r.status}`)))
  bugs.catch(() => { bugs = null })
  return bugs
}

// The packages to ask for, in the order of the file, and what is left over.
function yours() {
  const found = direct(text.value, manifest.value)
  if (found.problem) return found
  const askable = found.deps.filter(d => d.ask), kept = askable.filter(d => !leftOut.has(d.name)), asked = kept.slice(0, MOST)
  return {
    asked,
    over: kept.length - asked.length,
    chips: [...new Set(askable.filter(d => leftOut.has(d.name) || asked.includes(d)).map(d => d.name))],
    others: [...new Set(found.deps.filter(d => !d.ask).map(d => d.as))]
  }
}

function chip(name) {
  if (!chips.has(name)) {
    const button = el('button', { type: 'button', ariaLabel: PACKAGES.leave(name) }, name)
    button.onclick = () => {
      leftOut.has(name) ? leftOut.delete(name) : leftOut.add(name)
      forget()
      listNames()
    }
    chips.set(name, el('li', {}, button))
  }
  const item = chips.get(name)
  item.firstChild.setAttribute('aria-pressed', String(leftOut.has(name)))
  return item
}

// Says which names would be asked for, before anything is.
function listNames() {
  $('projectSecond').hidden = direct(text.value).problem !== 'manifest'
  const found = yours()
  if (found.problem) return asking.replaceChildren()
  const ul = asking.querySelector('ul') ?? el('ul'), n = found.asked.length
  arrange(ul, found.chips.map(chip))
  arrange(asking, [
    found.chips.length ? el('p', {}, n ? PACKAGES.will(n) : PACKAGES.none) : null,
    ul,
    found.others.length ? el('p', {}, PACKAGES.notAsked(found.others)) : null,
    found.over ? el('p', {}, PACKAGES.over(found.over)) : null
  ])
}

// Whatever still runs belongs to the old file.
function forget() {
  job = null
  button.stop('replaced')
  button.reset()
  clear()
}

function clear() {
  section.toggleAttribute('data-done', false)
  say.textContent = need.textContent = ''
  for (const node of [body, list, deep]) node.replaceChildren()
  close.hidden = use.hidden = true
  drawn = []
}

function runHere({ entry, version }) {
  fill({ pkg: entry.pkg, major: version ? String(parse(version).nums[0]) : 'newest', code: entry.line, want: entry.want })
  location.hash = '#see=life'
}

function card(hit) {
  const here = el('button', { type: 'button', className: 'quiet', onclick: () => runHere(hit) }, words.PROJECT.here)
  return el('li', {},
    el('p', {}, el('strong', {}, hit.entry.title)),
    el('p', {}, `${hit.name} ${hit.version ?? hit.range}`),
    el('p', {}, words.PROJECT.states[hit.state]),
    el('div', { className: 'row' }, el('a', { href: hit.entry.source, rel: 'noreferrer', target: '_blank' }, words.PROJECT.report), here, el('span', {}, words.PROJECT.checkedOn(hit.entry.checkedOn))))
}

const cards = hits => el('ul', { className: 'cards' }, ...hits.toSorted((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state)).map(card))

function checkLine(row) {
  fillUpdate({ pkg: row.dep.name, from: row.have, to: row.want, codes: [''] })
  location.hash = '#see=update'
}

// Which gone names your import lines ask for. Read from the field as it is now, and sent nowhere.
function mark() {
  const used = usedNames(code.value)
  let imported = false
  for (const row of drawn.filter(r => r.state === 'gone')) {
    const found = used.get(row.dep.as), hits = row.gone.filter(name => found?.names.has(name))
    imported ||= Boolean(found)
    for (const item of row.node.querySelectorAll('.gone li')) item.className = hits.includes(item.textContent) ? 'hit' : ''
    row.node.querySelector('.used').textContent = words.usedSaid({ pkg: row.dep.as, hits, whole: found?.whole, imported: Boolean(found) })
    const more = row.node.querySelector('details')
    if (more && hits.length) more.open = true
  }
  noImport.textContent = code.value.trim() && !imported ? PACKAGES.noImport : ''
}

// next marks the one row whose button is the next step.
function paint(row, next = false) {
  const gone = row.gone.map(name => el('li', {}, name))
  const ran = row.state === 'gone' || row.state === 'same', found = words.rowBugs(row.hits)
  const listed = gone.length ? el('ul', { className: 'gone' }, ...gone) : null
  row.node.replaceChildren(...[
    el('p', { className: 'what' }, el('strong', {}, words.rowSaid(row))),
    gone.length > 12 ? el('details', {}, el('summary', {}, PACKAGES.names(gone.length)), listed) : listed,
    gone.length ? el('p', { className: 'used' }) : null,
    found ? el('div', { className: 'bugs' }, el('p', {}, found), cards(row.hits.filter(h => h.state !== 'healthy'))) : null,
    ran ? el('button', { type: 'button', className: next ? 'go' : 'quiet', onclick: () => checkLine(row) }, PACKAGES.line) : null
  ].filter(Boolean))
}

const covers = (dep, f) => f.name === dep.name && (f.version ? f.version === dep.version : f.range === dep.range)

// Known bugs in what no row stands for.
function showDeep(hits, rows) {
  const rest = hits.filter(h => !rows.some(r => covers(r.dep, h)))
  deep.replaceChildren(...rest.length ? [rows.length ? el('p', {}, PACKAGES.deep) : null, cards(rest)].filter(Boolean) : [])
}

// Reads the files. Nothing is asked of npm here.
async function ready(signal) {
  clear()
  const first = read(text.value)
  if (first.problem) { say.textContent = words.PROJECT.problems[first.problem]; return }
  let entries = null
  try {
    entries = await shown()
  } catch {
    body.replaceChildren(el('p', {}, words.PROJECT.noList))
  }
  if (signal.reason === 'replaced') return
  const hits = entries ? check(first.found, entries) : []
  const found = yours()
  if (found.problem === 'broken' || found.problem === 'tooBig') { say.textContent = words.PROJECT.problems[found.problem]; return }
  if (found.problem || !found.asked.length) {
    need.textContent = found.problem ? PACKAGES[found.problem] : found.chips.length ? PACKAGES.none : PACKAGES.noDeps
    const headline = say.textContent = words.knownWords(hits)
    showDeep(headline ? hits : [], [])
    if (found.problem) manifest.focus()
    return
  }
  // A browser can bring back the text after a reload. The names are shown before any is sent.
  if (!asking.firstChild) {
    listNames()
    need.textContent = PACKAGES.readFirst
    return
  }
  const rows = found.asked.map(dep => ({
    dep, state: 'wait', why: '', gone: [], node: el('li'),
    hits: entries ? check([dep.version ? { name: dep.name, version: dep.version } : { name: dep.name, range: dep.range }], entries) : []
  }))
  return { rows, hits, skipped: first.skipped, noList: !entries }
}

const end = (row, state, why = '') => { Object.assign(row, { state, why }) }

// One package: what npm knows, then both releases in the box. Gives a reason when the whole run has to pause.
async function one(row, signal) {
  const { dep } = row
  let found
  try {
    found = await load(dep.name, { signal })
  } catch (e) {
    if (signal.aborted) return
    if (!words.ERROR[e.code]) throw e
    if (e.status === 429 || e.status === 503) return 'npm'
    // The first time the connection fails the run pauses. The same package again gets its row.
    if (e.code === 'network' && !row.tried) { row.tried = true; return 'network' }
    return end(row, 'npm', e.code)
  }
  const have = dep.version || found.rows.find(r => !r.gone && inRange(r.v, dep.range) === true)?.v
  if (!have) return end(row, 'unfit')
  row.have = have
  const mine = [...found.rows, ...found.left].find(r => r.v === have)
  const want = row.want = newest(found, have), newer = compare(want, have) > 0
  if (!mine || (mine.gone && !newer)) return end(row, 'missing')
  if (!newer) return end(row, parse(have).pre ? 'ahead' : 'newest')
  if (mine.gone) return end(row, 'stuck', [words.REASON.gone, ''])
  const ran = await names({ pkg: dep.name, releases: [have, want] }, signal)
  if (signal.aborted) return
  if (ran.why === 'noBox') return 'noBox'
  if (ran.why === 'busy') return 'jsdelivr'
  if (ran.why === 'network' && !row.tried) { row.tried = true; return 'network' }
  const [before, after] = ran.got
  if (!before || !after) return end(row, 'stuck', ran.got.map((side, i) => side ? '' : ran.reasons[i] || words.REASON.network))
  if (!before.length) return end(row, 'bare')
  row.gone = compareNames(before, after).gone.sort()
  end(row, row.gone.length ? 'gone' : 'same')
}

// A bug that lives in it puts a checked row right after the ones that lose names.
const rank = row => row.state !== 'gone' && row.state !== 'wait' && row.hits.some(h => h.state === 'lives') ? 1 : RANK[row.state]

function show(current, why) {
  const { rows } = current, said = words.packagesSaid(rows), done = rows.every(r => r.state !== 'wait')
  const ran = rows.filter(r => r.state === 'gone' || r.state === 'same')
  const sorted = rows.toSorted((a, b) => rank(a) - rank(b) || b.gone.length - a.gone.length)
  const next = done && sorted.find(r => ran.includes(r))
  say.textContent = said.headline
  body.replaceChildren(...[
    why && PACKAGES.stopped[why], ...said.facts,
    ran.some(r => !r.dep.version) && PACKAGES.from,
    ran.length > 0 && PACKAGES.main,
    current.skipped > 0 && PACKAGES.unread(current.skipped),
    current.noList && words.PROJECT.noList
  ].filter(Boolean).map(line => el('p', {}, line)))
  for (const row of sorted) paint(row, row === next)
  arrange(list, sorted.map(r => r.node))
  showDeep(current.hits, rows)
  close.textContent = PACKAGES.close
  close.hidden = false
  drawn = rows
  use.hidden = !rows.some(r => r.state === 'gone')
  mark()
  section.toggleAttribute('data-done', done)
}

async function run(signal) {
  const current = job ?? await ready(signal)
  if (!current || signal.reason === 'replaced') return
  job = null
  const { rows } = current
  const bar = el('progress', { max: rows.length, ariaLabel: PACKAGES.running }), count = el('p')
  const tell = () => {
    const done = rows.filter(r => r.state !== 'wait').length
    bar.value = done
    count.textContent = PACKAGES.progress(done, rows.length)
  }
  say.textContent = PACKAGES.running
  body.replaceChildren(bar, count)
  close.hidden = use.hidden = true
  for (const row of rows) paint(row)
  arrange(list, rows.map(r => r.node))
  showDeep(current.hits, rows)
  tell()
  reveal(say)

  let why
  for (const row of rows.filter(r => r.state === 'wait')) {
    why = await one(row, signal)
    if (why || signal.aborted) break
    paint(row)
    tell()
  }
  if (signal.reason === 'replaced') return
  show(current, why)
  if (rows.every(r => r.state !== 'wait')) return
  job = current
  return words.BUTTON.rest
}

const button = mainButton(form, $('projectGo'), say, run)
export const stop = button.stop

code.addEventListener('input', mark)
form.addEventListener('input', () => {
  forget()
  listNames()
})

for (const [id, area] of [['projectChoose', text], ['projectChooseManifest', manifest]]) {
  $(id).onclick = () => {
    target = area
    file.click()
  }
}
file.onchange = async () => {
  const [chosen] = file.files, area = target
  file.value = ''
  if (!chosen) return
  forget()
  // A file far over the limit is not even opened.
  if (chosen.size > 10e6) {
    say.textContent = words.PROJECT.problems.tooBig
    return
  }
  area.value = await chosen.text()
  forget()
  listNames()
}
