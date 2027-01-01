// Part 2: what must stay true, on the version you have and on the one you want.
import { load } from './registry.js'
import { prepare } from './imports.js'
import { compare, parse } from './versions.js'
import { answer, update } from './story.js'
import * as words from './words.js'
import { el, grow, jar, jarList, notes, reasons, inBox, recheck, reveal, mainButton, after } from './ui.js'

const MOST = 5, TIMES = 5
export const EXAMPLE = { pkg: 'lodash', from: '4.16.6', to: '4.17.0', codes: ["m.pick({ 'a.b': 1, a: { b: 2 } }, 'a.b')['a.b'] === 1"] }
const $ = id => document.getElementById(id)
const form = $('updateForm'), pkg = $('updatePkg'), from = $('updateFrom'), to = $('updateTo'), list = $('updateLines'), add = $('updateAdd')
const say = $('updateSay'), body = $('updateBody'), key = $('updateKey'), need = $('updateNeed')
let resume = null, made = 0

const areas = () => [...list.querySelectorAll('textarea')]
const known = row => row.state === 'ok' || row.state === 'bug'

// Numbers follow the order on screen. One line alone cannot be removed.
function number() {
  const all = [...list.children]
  all.forEach((field, i) => {
    const remove = field.querySelector('button')
    remove.textContent = words.UPDATE.remove(i + 1)
    remove.hidden = all.length === 1
  })
  add.hidden = all.length >= MOST
}

function addLine(source = '') {
  const id = `updateLine${++made}`
  const area = el('textarea', { id, rows: 1, spellcheck: false, value: source })
  area.setAttribute('autocapitalize', 'off')
  area.setAttribute('aria-describedby', 'updateLineHelp')
  const remove = el('button', { type: 'button', className: 'quiet' })
  const field = el('div', { className: 'field' }, el('label', { htmlFor: id }, words.UPDATE.line), area, el('div', {}, remove))
  remove.onclick = () => {
    const at = [...list.children].indexOf(field)
    field.remove()
    number()
    forget()
    areas()[Math.max(at - 1, 0)].focus()
  }
  list.append(field)
  number()
  grow(area)
  return area
}

function forget() {
  resume = null
  button.reset()
}

function clear() {
  forget()
  say.textContent = need.textContent = ''
  body.replaceChildren()
}

export const fromLink = state => fill(state)

export function fill({ pkg: name, from: have, to: want = '', codes }) {
  clear()
  pkg.value = name
  from.value = have
  to.value = want
  list.replaceChildren()
  for (const source of codes.slice(0, MOST)) addLine(source)
}

async function ready(signal) {
  const name = pkg.value.trim(), have = from.value.trim().replace(/^v/, ''), sources = areas().map(a => a.value.trim()).filter(Boolean)
  body.replaceChildren()
  say.textContent = need.textContent = ''
  const empty = !name ? pkg : !have ? from : !sources.length ? areas()[0] : null
  if (empty) {
    need.textContent = !name || !sources.length ? words.EMPTY.line : words.EMPTY.have
    return empty.focus()
  }
  const lines = sources.map(source => ({ source, ...prepare(source, name, true) }))
  const refused = lines.find(l => l.problem)
  if (refused) { say.textContent = words.refusal(refused); return }
  say.textContent = words.RUNNING
  reveal(say)
  let found
  try {
    found = await load(name, { signal })
  } catch (e) {
    if (!signal.aborted && !words.ERROR[e.code]) throw e
    if (signal.reason !== 'replaced') say.textContent = signal.aborted ? '' : words.ERROR[e.code](name)
    return
  }
  const every = [...found.rows, ...found.left]
  const top = found.rows.at(-1).v, tagged = found.rows.some(r => r.v === found.latest) ? found.latest : top
  // Empty means the tag npm calls latest, or the highest release when you are past that tag.
  const asked = to.value.trim().replace(/^v/, ''), want = asked || (parse(have) && compare(tagged, have) > 0 ? tagged : top)
  const first = every.find(r => r.v === have), last = every.find(r => r.v === want)
  if (!first || !last) { say.textContent = words.UPDATE.missing(first ? want : have); return }
  if (compare(want, have) <= 0) { say.textContent = asked ? words.UPDATE.lower : words.UPDATE.newest; return }
  const between = r => compare(r.v, have) > 0 && compare(r.v, want) < 0
  const releases = [first, ...found.rows.filter(between), last]
  for (const line of lines) line.rows = releases.map(r => ({ ...r, state: r.gone ? 'none' : 'wait', why: r.gone ? words.REASON.gone : '' }))
  return { pkg: name, from: have, to: want, lines, left: found.left.filter(r => parse(r.v) && between(r)).length, ms: 0 }
}

// The two ends of every line first. Then the middle, only for lines whose ends differ.
function plan(lines) {
  const ends = lines.map(line => ({ line, rows: [line.rows[0], line.rows.at(-1)] }))
  const changed = () => lines.filter(l => known(l.rows[0]) && known(l.rows.at(-1)) && l.rows[0].state !== l.rows.at(-1).state).map(line => ({ line, rows: line.rows }))
  return { ends, changed }
}

// Both ends of a line and the release where it changes, to be asked again.
const again = ({ rows }) => [...new Set([rows[0], rows.at(-1), rows[update(rows).at]])].filter(r => r && answer(r) !== null)

const card = (line, ...said) => el('li', {}, el('pre', {}, line.source), ...said,
  jarList(line.rows.filter(r => r.state !== 'wait').map(jar)), reasons(line.rows))

// The second run did not bear the first one out, so there is no verdict and nothing to copy.
function showUnsure(job, headline, said = []) {
  say.textContent = headline
  key.hidden = false
  body.replaceChildren(...[notes(said), el('ol', { className: 'cards' }, ...job.lines.map(line => card(line))), key].filter(Boolean))
}

function show(job) {
  const ran = job.lines.flatMap(l => l.rows.filter(known).map(r => r.v))
  const found = words.updateWords({ lines: job.lines, ran: new Set(ran).size, left: job.left, seconds: (job.ms / 1000).toFixed(1) })
  say.textContent = found.headline
  const cards = job.lines.map((line, i) => card(line, el('p', {}, el('strong', {}, found.lines[i]))))
  key.hidden = false
  // The first line that breaks leads the picture.
  const lead = job.lines[Math.max(found.lines.findIndex(s => s.startsWith('Breaks')), 0)]
  const codes = job.lines.map(l => l.source)
  const buttons = after({
    share: { see: 'update', pkg: job.pkg, from: job.from, to: job.to, codes },
    report: { headline: found.headline, lines: found.lines.map((s, i) => words.lineNumber(i, s)), facts: found.facts, notes: found.notes, code: codes.join('\n') },
    picture: { headline: found.headline, pkg: `${job.pkg} ${job.from} to ${job.to}`, code: lead.source, jars: lead.rows.filter(r => r.state !== 'wait') }
  })
  body.replaceChildren(...[el('ol', { className: 'cards' }, ...cards), ...found.facts.map(f => el('p', {}, f)), notes(found.notes), key, buttons.node].filter(Boolean))
}

async function run(signal) {
  const job = resume ?? await ready(signal)
  if (!job || signal.reason === 'replaced') return
  resume = null
  const { ends, changed } = plan(job.lines)
  const bar = el('progress', { max: 1, value: 0, ariaLabel: words.RUNNING }), count = el('p')
  say.textContent = words.RUNNING
  body.replaceChildren(bar, count)
  reveal(say)

  const planned = new Set(ends.flatMap(e => e.rows))
  const done = () => [...planned].filter(r => r.state !== 'wait').length
  const tell = () => { bar.max = planned.size; bar.value = done(); count.textContent = words.progress(done(), planned.size) }
  const started = performance.now()
  let end = { end: 'done' }
  for (const stage of [() => ends, changed]) {
    const parts = stage()
    for (const part of parts) for (const r of part.rows) planned.add(r)
    tell()
    for (const { line, rows } of parts) {
      end = await inBox({
        pkg: job.pkg, rows, kind: 'line', code: line.code, parts: line.parts, want: 'true',
        onRow: (i, result) => { Object.assign(rows[i], result); tell() }, onCount: () => {}
      }, signal)
      if (end.end !== 'done') break
    }
    if (end.end !== 'done') break
  }
  // The chosen releases five times more. The first difference ends it.
  let checking = false, differs = false, unsure = ''
  for (let round = 0; round < TIMES; round++) {
    for (const line of job.lines) {
      if (end.end !== 'done' || differs || unsure) break
      checking = true
      end = await recheck({ pkg: job.pkg, kind: 'line', code: line.code, parts: line.parts, want: 'true' }, again(line), signal)
      differs = end.differs
      unsure = end.unsure
    }
  }
  job.ms += performance.now() - started
  if (signal.reason === 'replaced') return

  if (end.end === 'done') {
    if (differs) return showUnsure(job, words.RANDOM, [words.NOTE.random])
    return unsure ? showUnsure(job, unsure) : show(job)
  }
  body.replaceChildren()
  if (end.end === 'typo') { say.textContent = words.typo(end.msg); return }
  say.textContent = (checking ? words.unsure : words.partial)(end.end, end.why, done(), planned.size)
  if (end.why === 'noBox' && !checking) return
  resume = job
  return words.BUTTON.rest
}

const button = mainButton(form, $('updateGo'), say, run)
export const stop = button.stop

addLine()
add.onclick = () => { forget(); addLine().focus() }
$('updateExample').onclick = () => {
  stop('replaced')
  fill(EXAMPLE)
}
form.addEventListener('input', e => {
  forget()
  need.textContent = ''
  if (e.target.tagName === 'TEXTAREA') grow(e.target)
})
