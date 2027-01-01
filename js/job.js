// One run from code to verdict, without the screen. The page and the command both come through here.
import { majors } from './registry.js'
import { parse, compare } from './versions.js'
import { answer, doubtful, life } from './story.js'
import { auto, lacks, mark, next } from './verdict.js'
import { digest } from './link.js'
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
  return { rows, groups, newest, all: groups.length > 1 || releases === 'all', every: from ? rows.length : found.rows.length, left: found.left.filter(wanted).length }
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
  const found = lives ? words.lifeWords({ groups: marked, newest: run.newest, left: run.left, want: run.want, seconds, told: said }) : told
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
