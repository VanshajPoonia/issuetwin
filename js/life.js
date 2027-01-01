// Part 1: one line, or a piece of code, on every release of one package.
import { load, majors } from './registry.js'
import { prepare } from './imports.js'
import { parse } from './versions.js'
import { doubtful } from './story.js'
import * as words from './words.js'
import { el, grow, jar, paint, jarList, arrange, notes, reasons, inBox, recheck, reveal, mainButton, after } from './ui.js'

const EXAMPLES = {
  key: { pkg: 'lodash', major: '4', code: "(m.zipObjectDeep(['__proto__.jar'],[1]), ({}).jar) === undefined" },
  flag: { pkg: 'minimist', major: 'all', code: "(m(['--__proto__.jar','1']), ({}).jar) === undefined" },
  month: { pkg: 'dayjs', major: '1', code: "m('2020-01-31').add(1,'month').format('YYYY-MM-DD') === '2020-02-29'" },
  dot: { way: 'changes', pkg: 'lodash', major: '4', code: "JSON.stringify(m.pick({ 'a.b': 1, a: { b: 2 } }, 'a.b'))" },
  id: {
    way: 'changes', pkg: 'zod', major: '1', code: `const z = require('zod');

const schema = z.object({ uuid: z.string().email() });
try {
  schema.parse({ uuid: 'foo@example.com' });
  schema.parse({ uuid: 'foo@example.com' });
} catch(err) {
  console.log('[EMAIL] This should not happen', err);
}

const schemaUUID = z.object({ uuid: z.string().uuid() });
try {
  schemaUUID.parse({ uuid: '1a657d0c-b676-4bbf-9d18-d9ecb8547d8d' });
  schemaUUID.parse({ uuid: '1a657d0c-b676-4bbf-9d18-d9ecb8547d8d' });
} catch(err) {
  console.log('[UUID] This should not happen', err);
}`
  }
}

const $ = id => document.getElementById(id)
const form = $('lifeForm'), pkg = $('lifePkg'), releases = $('lifeReleases'), line = $('lifeLine'), code = $('lifeCode'), want = $('lifeWant')
const say = $('lifeSay'), body = $('lifeBody'), need = $('lifeNeed')
const KEYS = { true: $('lifeKey'), changes: $('changeKey') }
let resume = null

const majorOf = row => parse(row.v).nums[0]

function choose(value) {
  if (![...releases.options].some(o => o.value === value)) releases.add(new Option(`${value}.x`, value))
  releases.value = value
}

function offer(rows) {
  const keep = releases.value
  releases.length = 2
  for (const { major } of majors(rows)) releases.add(new Option(`${major}.x`, String(major)))
  releases.value = [...releases.options].some(o => o.value === keep) ? keep : 'newest'
}

const way = () => form.elements.lifeWay.value

function chooseWay(value) {
  form.elements.lifeWay.value = value
  for (const node of form.querySelectorAll('[data-way]')) node.hidden = node.dataset.way !== value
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

export const fromLink = ({ codes, ...state }) => fill({ ...state, code: codes[0] })

export function fill({ way: how = 'true', pkg: name, major = 'newest', code: source, want: should = 'true' }) {
  clear()
  chooseWay(how)
  pkg.value = name
  releases.length = 2
  choose(String(major))
  const area = how === 'changes' ? code : line
  area.value = source
  want.value = should
  grow(area)
}

// Reads the form and asks npm which releases there are.
async function ready(signal) {
  const how = way(), area = how === 'changes' ? code : line
  const name = pkg.value.trim(), source = area.value.trim()
  body.replaceChildren()
  say.textContent = need.textContent = ''
  if (!name || !source) {
    need.textContent = how === 'true' ? words.EMPTY.line : words.EMPTY.code
    return (name ? area : pkg).focus()
  }
  const made = prepare(source, name, how === 'true')
  if (made.problem) { say.textContent = words.refusal(made); return }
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
  offer(found.rows)
  const all = majors(found.rows).map(m => m.major), newest = all.at(-1), wanted = releases.value
  const picked = wanted === 'all' ? all : [all.includes(Number(wanted)) ? Number(wanted) : newest]
  const rows = found.rows.filter(r => picked.includes(majorOf(r)))
    .map(r => ({ ...r, state: r.gone ? 'none' : 'wait', why: r.gone ? words.REASON.gone : '' }))
  const groups = picked.map(major => ({ major, rows: rows.filter(r => majorOf(r) === major) }))
  return { way: how, pkg: name, code: made.code, parts: made.parts, source, want: want.value, all: wanted === 'all', newest, groups, rows, left: found.left.filter(r => picked.includes(majorOf(r))).length, ms: 0 }
}

// The link names the major that was run, so it says the same thing next year.
const share = job => ({ see: 'life', way: job.way, pkg: job.pkg, major: job.all ? 'all' : String(job.groups[0].major), want: job.want, codes: [job.source] })
const afterResult = (job, found, extra) => after({
  share: share(job),
  report: { headline: found.headline, lines: found.lines, facts: found.facts, code: job.source, ...extra },
  picture: { headline: found.headline, pkg: job.pkg, code: job.source, jars: job.rows.map((r, i) => ({ state: r.state, letter: found.letters?.[i] })) }
})

function showChanges(job, lists, jars) {
  const found = words.changeWords({ groups: job.groups, left: job.left, seconds: (job.ms / 1000).toFixed(1) })
  say.textContent = found.headline
  job.rows.forEach((r, i) => paint(jars.get(r), r, found.letters[i]))
  const answers = list => el('ol', { className: 'answers' }, ...list.map(part => el('li', {},
    part.title ? el('strong', {}, part.title) : null, part.between ? el('p', {}, part.between) : null, el('pre', {}, part.out), part.cut ? el('p', {}, words.CUT) : null)))
  const groups = lists.flatMap((list, i) => [found.lines[i] ? el('p', {}, found.lines[i]) : null, list, answers(found.parts[i])])
  const buttons = afterResult(job, found, { parts: found.parts.flat(), notes: found.notes })
  const lettered = found.letters.some(Boolean)
  arrange(body, [...found.facts.map(f => el('p', {}, f)), notes(found.notes), ...groups, lettered ? KEYS.changes : null, reasons(job.rows), buttons])
}

function show(job, lists) {
  const found = words.lifeWords({ groups: job.groups, newest: job.newest, left: job.left, want: job.want, seconds: (job.ms / 1000).toFixed(1) })
  say.textContent = found.headline
  const parts = [...found.facts.map(f => el('p', {}, f)), notes(found.notes)].filter(Boolean)
  const jars = lists.flatMap((list, i) => found.lines[i] ? [el('p', {}, found.lines[i]), list] : [list])
  const buttons = afterResult(job, found, { notes: found.notes })
  arrange(body, [...found.lines.length ? [...jars, ...parts] : [...parts, ...jars], KEYS.true, reasons(job.rows), buttons])
}

// The second run did not bear the first one out, so there is no story and nothing to copy.
function showUnsure(job, lists, headline, said = []) {
  say.textContent = headline
  arrange(body, [notes(said), ...lists, job.way === 'true' ? KEYS.true : null, reasons(job.rows)])
}

async function run(signal) {
  const job = resume ?? await ready(signal)
  if (!job || signal.reason === 'replaced') return
  resume = null
  const { rows } = job, key = KEYS[job.way]
  const jars = new Map(rows.map(r => [r, jar(r)]))
  const lists = job.groups.map(g => jarList(g.rows.map(r => jars.get(r))))
  const bar = el('progress', { max: rows.length, value: 0, ariaLabel: words.RUNNING }), count = el('p')
  key.hidden = false
  say.textContent = words.RUNNING
  body.replaceChildren(...[words.many(rows.length) && el('p', {}, words.many(rows.length))].filter(Boolean), bar, count, ...lists, key)
  reveal(say)

  let done = 0
  const started = performance.now()
  const box = { pkg: job.pkg, kind: job.way === 'changes' ? 'code' : 'line', code: job.code, parts: job.parts, want: job.want }
  let end = await inBox({
    ...box, rows,
    onRow: (i, result) => { Object.assign(rows[i], result); paint(jars.get(rows[i]), rows[i]) },
    onCount: (n, total) => { done = n; bar.value = n; count.textContent = words.progress(n, total) }
  }, signal)
  // No claim until the answers that matter came out the same a second time.
  const again = end.end === 'done'
  if (again) end = await recheck(box, doubtful(job.groups.map(g => g.rows)), signal)
  job.ms += performance.now() - started
  if (signal.reason === 'replaced') return

  if (end.end === 'done') {
    if (end.differs) return showUnsure(job, lists, words.RANDOM, [words.NOTE.random])
    if (end.unsure) return showUnsure(job, lists, end.unsure)
    return job.way === 'true' ? show(job, lists) : showChanges(job, lists, jars)
  }
  if (end.end === 'typo') { say.textContent = words.typo(end.msg); body.replaceChildren(); return }
  say.textContent = (again ? words.unsure : words.partial)(end.end, end.why, done, rows.length)
  if (end.why === 'noBox' && !again) { body.replaceChildren(); return }
  resume = job
  arrange(body, [...lists, key])
  return words.BUTTON.rest
}

const button = mainButton(form, $('lifeGo'), say, run)
export const stop = button.stop

form.addEventListener('input', e => {
  forget()
  need.textContent = ''
  if (e.target.tagName === 'TEXTAREA') grow(e.target)
  if (e.target.name !== 'lifeWay') return
  stop('replaced')
  chooseWay(way())
  say.textContent = ''
  body.replaceChildren()
})
form.addEventListener('click', e => {
  const example = EXAMPLES[e.target.dataset.example]
  if (!example) return
  stop('replaced')
  fill(example)
})
pkg.addEventListener('change', async () => {
  const name = pkg.value.trim(), keep = releases.value
  releases.length = 2
  releases.value = keep === 'all' ? 'all' : 'newest'
  try {
    const found = await load(name)
    if (pkg.value.trim() === name) offer(found.rows)
  } catch (e) {
    if (!words.ERROR[e.code]) throw e // the button says why when it is pressed
  }
})
