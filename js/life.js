// Part 1: one line or a piece of code on every release of one package.
import { load, majors } from './registry.js'
import { prepare } from './imports.js'
import { parse } from './versions.js'
import * as words from './words.js'
import { el, grow, jar, paint, jarList, inBox, mainButton } from './ui.js'

const EXAMPLES = {
  key: { pkg: 'lodash', major: '4', code: "(m.zipObjectDeep(['__proto__.jar'],[1]), ({}).jar) === undefined" },
  flag: { pkg: 'minimist', major: 'all', code: "(m(['--__proto__.jar','1']), ({}).jar) === undefined" },
  month: { pkg: 'dayjs', major: '1', code: "m('2020-01-31').add(1,'month').format('YYYY-MM-DD') === '2020-02-29'" }
}

const $ = id => document.getElementById(id)
const form = $('lifeForm'), pkg = $('lifePkg'), releases = $('lifeReleases'), line = $('lifeLine'), want = $('lifeWant')
const say = $('lifeSay'), body = $('lifeBody'), key = $('lifeKey')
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

function forget() {
  resume = null
  button.reset()
}

function clear() {
  forget()
  say.textContent = ''
  body.replaceChildren()
}

export function fill({ pkg: name, major = 'newest', code, want: should = 'true' }) {
  clear()
  pkg.value = name
  releases.length = 2
  choose(String(major))
  line.value = code
  want.value = should
  grow(line)
}

// Reads the form and asks npm which releases there are.
async function ready(signal) {
  const name = pkg.value.trim(), source = line.value.trim()
  body.replaceChildren()
  say.textContent = ''
  if (!name || !source) return (name ? line : pkg).focus()
  const made = prepare(source, name)
  if (made.problem) { say.textContent = words.refusal(made); return }
  say.textContent = words.RUNNING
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
  return { pkg: name, code: made.code, source, want: want.value, newest, groups, rows, left: found.left.filter(r => picked.includes(majorOf(r))).length, ms: 0 }
}

function reasons(rows) {
  const by = new Map()
  for (const r of rows) if (r.state === 'none') by.set(r.why, [...by.get(r.why) ?? [], r.v])
  const total = rows.filter(r => r.state === 'none').length
  return total ? el('details', {}, el('summary', {}, words.couldNot(total)), el('ul', {}, ...[...by].map(([why, list]) => el('li', {}, `${why}: ${list.join(', ')}`)))) : null
}

function show(job, lists) {
  const found = words.lifeWords({ groups: job.groups, newest: job.newest, left: job.left, want: job.want, seconds: (job.ms / 1000).toFixed(1) })
  say.textContent = found.headline
  const parts = [
    ...found.facts.map(f => el('p', {}, f)),
    found.notes.length ? el('ul', { className: 'notes' }, ...found.notes.map(n => el('li', {}, n))) : null
  ].filter(Boolean)
  const jars = lists.flatMap((list, i) => found.lines[i] ? [el('p', {}, found.lines[i]), list] : [list])
  body.replaceChildren(...found.lines.length ? [...jars, ...parts] : [...parts, ...jars], key, ...[reasons(job.rows)].filter(Boolean))
}

async function run(signal) {
  const job = resume ?? await ready(signal)
  if (!job || signal.reason === 'replaced') return
  resume = null
  const { rows } = job
  const jars = new Map(rows.map(r => [r, jar(r)]))
  const lists = job.groups.map(g => jarList(g.rows.map(r => jars.get(r))))
  const bar = el('progress', { max: rows.length, value: 0, ariaLabel: words.RUNNING }), count = el('p')
  key.hidden = false
  say.textContent = words.RUNNING
  body.replaceChildren(...[words.many(rows.length) && el('p', {}, words.many(rows.length))].filter(Boolean), bar, count, ...lists, key)

  let done = 0
  const started = performance.now()
  const end = await inBox({
    pkg: job.pkg, rows, kind: 'line', code: job.code, want: job.want,
    onRow: (i, result) => { Object.assign(rows[i], result); paint(jars.get(rows[i]), rows[i]) },
    onCount: (n, total) => { done = n; bar.value = n; count.textContent = words.progress(n, total) }
  }, signal)
  job.ms += performance.now() - started
  if (signal.reason === 'replaced') return

  if (end.end === 'done') return show(job, lists)
  if (end.end === 'typo') { say.textContent = words.typo(end.msg); body.replaceChildren(); return }
  say.textContent = words.partial(end.end, end.why, done, rows.length)
  if (end.why === 'noBox') { body.replaceChildren(); return }
  resume = job
  body.replaceChildren(...lists, key)
  return words.BUTTON.rest
}

const button = mainButton(form, $('lifeGo'), run)
export const stop = button.stop

form.addEventListener('input', e => {
  forget()
  if (e.target === line) grow(line)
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
