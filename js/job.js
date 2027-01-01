// One run from code to verdict, without the screen. The page and the command both come through here.
import { load, majors } from './registry.js'
import { parse, compare } from './versions.js'
import { prepare, goodName } from './imports.js'
import { packageName } from './paste.js'
import { answer, doubtful, life } from './story.js'
import { auto, lacks, mark, next, stopped } from './verdict.js'
import { digest, write, SITE } from './link.js'
import { inBox, recheck } from './ui.js'
import * as words from './words.js'

const majorOf = row => parse(row.v).nums[0]

// The releases of one run. releases is 'newest', 'all' or a major. from takes every release since that one.
export function choose(found, releases, from) {
  const all = majors(found.rows).map(m => m.major), newest = all.at(-1)
  const major = all.includes(Number(releases)) ? Number(releases) : newest
  const wanted = r => from ? compare(r.v, from) >= 0 : releases === 'all' ? all.includes(majorOf(r)) : majorOf(r) === major
  const rows = found.rows.filter(wanted).map(r => ({ ...r, state: r.gone ? 'none' : 'wait', why: r.gone ? words.REASON.gone : '' }))
  const groups = majors(rows).map(({ major }) => ({ major, rows: rows.filter(r => majorOf(r) === major) }))
  return { rows, groups, newest, part: Boolean(from), all: groups.length > 1 || releases === 'all', every: from ? rows.length : found.rows.length, left: found.left.filter(wanted).length }
}

// Runs the releases and then the answers that matter once more. onRow and onCount follow the first run.
export async function measure(run, signal, { onRow = () => {}, onCount = () => {} } = {}) {
  const box = { pkg: run.pkg, kind: run.want === 'true' ? 'code' : 'line', code: run.code, parts: run.parts, want: run.want }
  const started = performance.now()
  let done = 0
  let end = await inBox({
    ...box, rows: run.rows,
    onRow: (i, result) => { Object.assign(run.rows[i], result); onRow(i) },
    onCount: (n, total) => { done = n; onCount(n, total) }
  }, signal)
  // No claim until the answers that matter came out the same a second time.
  const again = end.end === 'done'
  if (again) end = await recheck(box, doubtful(run.groups.map(g => g.rows)), signal)
  run.ms += performance.now() - started
  return { ...end, again, done }
}

// The answers that are the bug before anybody presses: those a link marks, else false where the code says it itself.
export function first(run) {
  const told = new Set(run.rows.map(answer).filter(a => a !== null && run.sent.includes(digest(a))))
  return { bad: told.size ? told : run.want !== 'true' ? null : auto(run.rows), said: told.size > 0 }
}

// Everything a finished run says. bad holds the answers that are the bug, or null when nobody said so yet.
export function verdict(run, bad, said) {
  const marked = run.groups.map(g => ({ ...g, rows: bad ? mark(g.rows, bad) : g.rows })), rows = marked.flatMap(g => g.rows)
  const seconds = (run.ms / 1000).toFixed(1), plain = run.want !== 'true'
  const told = words.changeWords({ groups: run.groups, left: run.left, seconds })
  const fix = plain ? null : lacks(run)
  const lives = bad !== null || plain
  const found = lives ? words.lifeWords({ groups: marked, newest: run.newest, left: run.left, want: run.want, seconds, told: said, part: run.part }) : told
  if (lives && rows.some(r => r.unseen && r.state === 'bug')) found.notes.unshift(words.NOTE.unseen)
  if (lives && !plain && !said && rows.some(r => r.state === 'bug')) found.notes.unshift(words.NOTE.bare)
  // Every different answer once, with all the places where it stands.
  const kinds = new Map()
  for (const part of told.parts.flat()) kinds.has(part.key) ? kinds.get(part.key).push(part) : kinds.set(part.key, [part])
  const same = lives ? marked.every(g => life(g.rows).end === 'clean') : kinds.size === 1
  const step = same && !run.all && run.every > run.rows.length ? { kind: 'older' } : lives ? next(marked, run.newest) : { kind: 'none' }
  const shared = { see: 'life', way: plain ? 'true' : 'changes', pkg: run.pkg, major: run.all ? 'all' : String(run.groups[0].major), want: run.want, codes: [run.source], bug: said ? [...bad].map(digest) : [] }
  return { marked, rows, told, fix, lives, found, kinds, step, shared }
}

// The bug of one line of releases, from its first day to the release where it was gone.
function bugIn({ rows }) {
  const { events, end } = life(rows), start = events.findLast(e => e.kind !== 'gone')
  if (!start) return null
  const gone = events.at(-1).kind === 'gone' ? events.at(-1) : null
  return { since: rows[start.i].v, gone: gone ? rows[gone.i].v : null, alive: end === 'alive' ? true : end === 'gone' ? false : null, sure: start.sure && (!gone || gone.sure) }
}

// 0 no bug or the same answer, 1 alive or changed, 2 nothing to compare, 3 we can't tell. newest is the newest release npm still has.
function exitCode(run, said, newest) {
  if (said.fix) return 2
  const ran = run.rows.filter(r => r.out != null)
  if (ran.every(stopped)) return 3
  if (said.lives) return newest.state === 'bug' ? 1 : newest.state === 'ok' ? 0 : 3
  if (said.found.headline === words.UNSEEN) return 3
  return said.kinds.size > 1 ? 1 : newest.out == null ? 3 : 0
}

const nextOf = ({ kind, to, major }) => kind === 'none' ? null : { kind, ...to && { to }, ...major !== undefined && { major } }

// An answer that claims nothing, with the headline that says why.
export const nothing = (end, pkg, headline, releases = null) => ({ end, exit: end === 'input' ? 2 : 3, package: pkg, releases, headline, lines: [], bug: null, answers: [], couldNotRun: [], next: null, link: null })

// A finished or broken run as plain data. It claims nothing unless the run and its second look both ended.
export function result(run, end) {
  const releases = { from: run.rows[0].v, to: run.rows.at(-1).v, count: run.rows.length }
  const none = (kind, headline) => nothing(kind, run.pkg, headline, releases)
  if (end.end === 'typo') return none('input', words.typo(end.msg))
  if (end.end !== 'done') return none('paused', (end.again ? words.unsure : words.partial)(end.end, end.why, end.done, run.rows.length))
  if (end.differs) return none('unsure', words.RANDOM)
  if (end.unsure) return none('unsure', end.unsure)
  const { bad, said } = first(run), told = verdict(run, bad, said)
  const newest = told.rows.findLast(r => r.why !== words.REASON.gone), exit = exitCode(run, told, newest)
  const hash = write(told.shared)
  return {
    end: 'done', exit, package: run.pkg, releases,
    headline: told.fix?.headline ?? told.found.headline,
    lines: [...told.found.lines, ...exit === 3 && newest?.state === 'none' ? [words.NEWEST_UNKNOWN(newest.v)] : []],
    bug: told.lives ? bugIn(told.marked.at(-1)) : null,
    answers: told.told.parts.flatMap((parts, i) => parts.map(p => ({ from: run.groups[i].rows[p.from].v, to: run.groups[i].rows[p.to].v, count: p.count, bug: Boolean(bad?.has(p.key)), output: p.out }))),
    couldNotRun: told.rows.filter(r => r.state === 'none').map(r => ({ release: r.v, why: r.why })),
    next: told.fix ? null : nextOf(told.step),
    link: hash && SITE + hash
  }
}

// Runs inside a page of ours, for the command. releases is 'newest', 'all' or a major. from is the oldest release to run.
export async function job({ pkg: asked, code, releases = 'newest', from }) {
  const pkg = packageName(asked), source = code.trim()
  const stop = (end, headline) => nothing(end, pkg, headline)
  if (!goodName(pkg)) return stop('input', words.ERROR.badName())
  if (!source) return stop('input', words.EMPTY.code)
  const made = prepare(source, pkg)
  if (made.problem) return stop('input', words.refusal(made))
  let found
  try {
    found = await load(pkg)
  } catch (e) {
    if (!words.ERROR[e.code]) throw e
    return stop(e.code === 'unknown' ? 'input' : 'down', words.ERROR[e.code](pkg))
  }
  if (from && !found.rows.some(r => r.v === from)) return stop('input', words.UPDATE.missing(from))
  if (/^\d+$/.test(releases) && !majors(found.rows).some(m => m.major === Number(releases))) return stop('input', words.NO_MAJOR(releases))
  const run = { pkg, repo: found.repo, code: made.code, parts: made.parts, source, want: 'true', sent: [], ms: 0, ...choose(found, releases, from) }
  return result(run, await measure(run, new AbortController().signal))
}
