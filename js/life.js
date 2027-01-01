// Part 1: a piece of code on every release of one package.
import { load, majors } from './registry.js'
import { prepare } from './imports.js'
import { openIssue, reads, current, restore, drop, startLine, picked, watch, setUp, offerButton } from './from.js'
import { parse } from './versions.js'
import { answer, doubtful, life } from './story.js'
import { auto, mark, next } from './verdict.js'
import { readPaste, best, packageName } from './paste.js'
import { digest } from './link.js'
import { EXAMPLES } from './examples.js'
import { repair, nextStep } from './step.js'
import * as words from './words.js'
import { el, grow, jar, paint, jarList, shelf, arrange, notes, reasons, inBox, recheck, reveal, mainButton, after } from './ui.js'

const $ = id => document.getElementById(id)
const form = $('lifeForm'), pkg = $('lifePkg'), releases = $('lifeReleases'), code = $('lifeCode'), took = $('lifeTook')
const say = $('lifeSay'), body = $('lifeBody'), need = $('lifeNeed'), section = $('life')
const KEYS = { life: $('lifeKey'), changes: $('changeKey') }
// want: only an old link still asks for a throw. sent: the answers a link calls the bug.
let resume = null, want = 'true', sent = []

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
  startLine(rows, releases.value, choose)
}

// Whatever still runs belongs to the old form.
function forget() {
  resume = null
  button.stop('replaced')
  button.reset()
}

function empty() {
  section.toggleAttribute('data-done', false)
  say.textContent = need.textContent = ''
  body.replaceChildren()
  offerButton(null)
}

export function fromLink({ issue, text, codes, ...state }) {
  if (issue) return fill({ pkg: '', code: `https://github.com/${issue.owner}/${issue.repo}/issues/${issue.number}` })
  if (text === undefined) return fill({ ...state, code: codes[0] })
  // npm is not asked before the press, so the name is set here and not by name().
  const pieces = readPaste(text).pieces ?? [{ code: text, pkgs: [] }], at = best(pieces, null)
  fill({ pkg: pieces[at].pkgs[0] ?? '', code: pieces[at].code })
  if (pieces[at].code !== text.trim()) take(pieces, at, i => words.PASTE.took(i + 1, pieces.length))
}

export function fill({ pkg: name, major = 'newest', code: source, want: should = 'true', bug = [] }) {
  forget()
  drop()
  empty()
  took.replaceChildren()
  pkg.value = name
  releases.length = 2
  choose(String(major))
  code.value = source
  want = should
  sent = bug
  grow(code)
  button.reset()
}

// What the code imports always wins over the name in the field.
function name(pkgs) {
  if (!pkgs.length || pkgs.includes(pkg.value.trim())) return
  pkg.value = pkgs[0]
  pkg.dispatchEvent(new Event('change'))
}

// A paste can be code, a whole issue or an address.
function understand() {
  const text = code.value, found = readPaste(text)
  if (found.pkg) { name([found.pkg]); code.value = ''; took.textContent = words.PASTE.pkg(found.pkg); return }
  if (!found.pieces) return
  const { pieces } = found
  if (pieces[0].code === text.trim()) return name(pieces[0].pkgs)
  const back = quiet(words.PASTE.back, () => { forget(); empty(); code.value = text; took.replaceChildren(); grow(code); button.reset(); code.focus() })
  const at = best(pieces, pkg.value.trim() || null)
  name(pieces[at].pkgs)
  take(pieces, at, i => words.PASTE.took(i + 1, pieces.length), back)
}

const quiet = (label, onclick) => el('button', { type: 'button', className: 'quiet', onclick }, label)

// Puts one piece of a longer text in the field. about says what stands under it.
function take(pieces, at, about, ...more) {
  code.value = pieces[at].code
  grow(code)
  const other = () => {
    const to = (at + 1) % pieces.length
    forget()
    empty()
    name(pieces[to].pkgs)
    take(pieces, to, about, ...more)
  }
  took.replaceChildren(about(at), ...pieces.length > 1 ? [' ', quiet(words.PASTE.other, other)] : [], ...more)
  button.reset()
}

// Reads the form and asks npm which releases there are.
async function ready(signal) {
  empty()
  pkg.value = packageName(pkg.value)
  const name = pkg.value, source = code.value.trim(), read = readPaste(source)
  if (read.problem && read.problem !== 'empty') { say.textContent = words.PASTE[read.problem]; return }
  if (read.pkg) { say.textContent = words.PASTE.pkg(read.pkg); return }
  if (!name || !source) {
    need.textContent = source ? words.EMPTY.pkg : words.EMPTY.code
    return (source ? pkg : code).focus()
  }
  const made = prepare(source, name, want !== 'true')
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
  return {
    pkg: name, repo: found.repo, from: current(), code: made.code, parts: made.parts, source, want, sent, groups, rows, newest, all: wanted === 'all', every: found.rows.length,
    left: found.left.filter(r => picked.includes(majorOf(r))).length, ms: 0
  }
}

const reuse = (job, state) => {
  fill({ pkg: job.pkg, major: job.all ? 'all' : String(job.groups.at(-1).major), code: job.source, want: job.want, ...state })
  restore(job.from)
  button.start()
}

// Draws the finished run. bad holds the answers that are the bug, or null when nobody said so yet.
function show(job, bad, said) {
  const marked = job.groups.map(g => ({ ...g, rows: bad ? mark(g.rows, bad) : g.rows })), rows = marked.flatMap(g => g.rows)
  const seconds = (job.ms / 1000).toFixed(1), plain = job.want !== 'true'
  const told = words.changeWords({ groups: job.groups, left: job.left, seconds })
  const fix = plain ? null : repair(job, text => reuse(job, { code: text }))
  const lives = bad !== null || plain
  const found = lives ? words.lifeWords({ groups: marked, newest: job.newest, left: job.left, want: job.want, seconds, told: said }) : told
  if (lives && rows.some(r => r.unseen && r.state === 'bug')) found.notes.unshift(words.NOTE.unseen)
  if (lives && !plain && !said && rows.some(r => r.state === 'bug')) found.notes.unshift(words.NOTE.bare)
  say.textContent = fix?.headline ?? found.headline
  const jars = rows.map((r, i) => { const li = jar(r); if (!lives) paint(li, r, told.letters[i]); return li })
  const kindOf = rows.map((r, i) => lives ? r.state : told.letters[i])
  let at = 0
  const shelves = marked.flatMap((g, i) => [found.lines[i] ? el('p', {}, found.lines[i]) : null, shelf(jars.slice(at, at + g.rows.length), kindOf.slice(at, at += g.rows.length))])

  // Every different answer once, with the press that calls it the bug.
  const kinds = new Map()
  for (const part of told.parts.flat()) kinds.has(part.key) ? kinds.get(part.key).push(part) : kinds.set(part.key, [part])
  const press = key => {
    const now = new Set(said ? bad : [])
    bad?.has(key) ? now.delete(key) : now.add(key)
    // Taking back what false said by itself leaves the question open.
    show(job, now.size ? now : said ? auto(job.rows) : null, now.size > 0)
    section.querySelector('.say').scrollIntoView({ block: 'nearest' })
    const pressed = body.querySelector(`[data-answer="${digest(key)}"]`), folded = pressed?.closest('details')
    if (folded) folded.open = true
    pressed?.focus()
  }
  const cards = el('ol', { className: 'answers' }, ...[...kinds].map(([key, parts]) => {
    const on = Boolean(bad?.has(key)), choice = el('button', { type: 'button', className: on ? 'quiet' : '' }, on ? words.NEXT.unmark : words.NEXT.mark)
    choice.dataset.answer = digest(key)
    choice.setAttribute('aria-pressed', String(on))
    choice.onclick = () => press(key)
    return el('li', {}, el('strong', {}, merged(parts)), ...parts.filter(p => p.between).map(p => el('p', {}, p.between)), el('pre', {}, parts[0].out), parts[0].cut ? el('p', {}, words.CUT) : null, choice)
  }))
  const answers = plain || fix || !kinds.size ? null : lives ? (said || kinds.size > 1) && el('details', { open: said }, el('summary', {}, words.NEXT.every(kinds.size)), cards) : el('div', { className: 'results' }, el('p', { className: 'ask' }, kinds.size > 1 ? words.NEXT.which : words.NEXT.only), cards)

  const same = lives ? marked.every(g => life(g.rows).end === 'clean') : kinds.size === 1
  const step = same && !job.all && job.every > job.rows.length ? { kind: 'older' } : lives ? next(marked, job.newest) : { kind: 'none' }
  const bug = said ? [...bad].map(digest) : []
  const shared = { see: 'life', way: plain ? 'true' : 'changes', pkg: job.pkg, major: job.all ? 'all' : String(job.groups[0].major), want: job.want, codes: [job.source], bug }
  const report = { headline: found.headline, lines: found.lines, parts: lives ? sides(marked, bad) : told.parts.flat(), facts: found.facts, notes: found.notes.filter(n => n !== words.NOTE.unseen), code: job.source }
  const picture = { headline: found.headline, pkg: job.pkg, code: job.source, jars: rows.map((r, i) => ({ state: r.state, letter: lives ? '' : told.letters[i] })) }
  const tools = after({ share: shared, report, picture })
  // Code from an issue goes back to it, once there is something to say.
  const issue = lives && rows.some(r => r.state !== 'none') ? job.from : null
  const act = fix ? fix.node : nextStep(step, { job, marked, report, tools, issue, story: lives ? life(marked.at(-1).rows) : null, run: major => reuse(job, { major, bug }) })
  section.toggleAttribute('data-done', true)
  offerButton(tools)
  const key = fix ? null : lives ? KEYS.life : told.letters.some(Boolean) ? KEYS.changes : null
  for (const k of Object.values(KEYS)) k.hidden = k !== key
  arrange(body, [...found.facts.map(f => el('p', {}, f)), fix ? null : act, fix?.node, notes(found.notes), lives ? null : answers, ...shelves, key, reasons(rows), lives ? answers : null, fix ? null : tools.node])
}

// For the report: what the last healthy release printed and what the first bad one printed.
function sides(groups, bad) {
  if (!bad) return []
  const rows = groups.at(-1).rows, story = life(rows), start = story.events.findLast(e => e.kind !== 'gone')
  if (!start) return []
  const good = rows.slice(0, start.i).findLast(r => r.state === 'ok') ?? rows.find(r => r.state === 'ok')
  return [good, rows[start.i]].filter(Boolean).map(r => ({ title: `${r.v} gives`, out: r.out, cut: r.cut }))
}

// 'D. 1.9.1 to 1.11.17, 25 releases' and the same letter in two other lines read as one title.
const merged = parts => [parts[0].title, ...parts.slice(1).map(p => p.title.replace(/^\S+ /, ''))].join(' and ')

// The second run did not bear the first one out, so there is no story and nothing to copy.
function showUnsure(job, lists, headline, said = []) {
  say.textContent = headline
  arrange(body, [notes(said), ...lists, reasons(job.rows)])
}

// What openIssue may touch. A piece of an issue is new code, so nothing of the old form stays.
const issueForm = {
  took, say, need, pkg, releases, offer,
  put(pieces, at, about) {
    releases.length = 2
    want = 'true'
    sent = []
    take(pieces, at, about)
  }
}

async function run(signal) {
  const { issue } = resume ? {} : readPaste(code.value)
  if (issue) {
    const link = code.value
    empty()
    await openIssue(issue, signal, issueForm)
    // New code under the button is a stranger's, so a double press must not run it.
    if (!signal.aborted && code.value !== link) button.hold()
    return
  }
  const job = resume ?? await ready(signal)
  if (!job || signal.reason === 'replaced') return
  resume = null
  const { rows } = job
  const jars = new Map(rows.map(r => [r, jar(r)]))
  const lists = job.groups.map(g => jarList(g.rows.map(r => jars.get(r))))
  const bar = el('progress', { max: rows.length, value: 0, ariaLabel: words.RUNNING }), count = el('p')
  for (const key of Object.values(KEYS)) key.hidden = true
  say.textContent = words.RUNNING
  body.replaceChildren(...[words.many(rows.length) && el('p', {}, words.many(rows.length))].filter(Boolean), bar, count, ...lists)
  reveal(say)

  let done = 0
  const started = performance.now(), plain = job.want !== 'true'
  const box = { pkg: job.pkg, kind: plain ? 'line' : 'code', code: job.code, parts: job.parts, want: job.want }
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
    const told = new Set(rows.map(answer).filter(a => a !== null && job.sent.includes(digest(a))))
    return show(job, told.size ? told : plain ? null : auto(rows), told.size > 0)
  }
  if (end.end === 'typo') { say.textContent = words.typo(end.msg); body.replaceChildren(); return }
  say.textContent = (again ? words.unsure : words.partial)(end.end, end.why, done, rows.length)
  if (end.why === 'noBox' && !again) { body.replaceChildren(); return }
  resume = job
  arrange(body, lists)
  return words.BUTTON.rest
}

// With a link to an issue in the field the press reads it.
const button = mainButton(form, $('lifeGo'), say, run, () => reads(code.value))
export const stop = button.stop

form.addEventListener('input', e => {
  forget()
  empty()
  if (e.target === releases) picked()
  if (e.target !== code) return
  want = 'true'
  sent = []
  grow(code)
  took.replaceChildren()
  if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') understand()
})
watch(code, releases)
setUp({ mark: $('mark'), said: $('markSay'), button: $('readme') })
// Typed code names its package once the field is left, not at every letter.
code.addEventListener('change', () => {
  const { pieces } = readPaste(code.value)
  if (pieces?.[0].code === code.value.trim()) name(pieces[0].pkgs)
})
section.addEventListener('click', e => {
  const example = EXAMPLES[e.target.dataset.example]
  if (!example) return
  fill(example)
  button.start()
})
pkg.addEventListener('change', async () => {
  pkg.value = packageName(pkg.value)
  const name = pkg.value, keep = releases.value
  releases.length = 2
  releases.value = keep === 'all' ? 'all' : 'newest'
  if (!name) return
  try {
    const found = await load(name)
    if (pkg.value === name) offer(found.rows)
  } catch (e) {
    if (!words.ERROR[e.code]) throw e // the button says why when it is pressed
  }
})
