// Turns what every release printed into the life of a bug, once somebody or the code itself says which answer is the bug.
import { answer, life } from './story.js'
import { STOPPED, REASON } from './words.js'

const ran = r => r.out != null
export const stopped = r => ran(r) && r.out.split('\n').some(l => l.startsWith(STOPPED))

// Code that prints only true or false has said itself what the bug is. A release that stopped is then unknown.
export function speaks(rows) {
  const told = rows.filter(r => ran(r) && !stopped(r))
  return told.length > 0 && told.every(r => r.out === 'true' || r.out === 'false')
}
export const auto = rows => speaks(rows) && rows.some(r => r.out === 'true') ? new Set(['false']) : null

// bad holds answers as answer() gives them, so the text on the page decides. Nothing printed is an answer too.
export function mark(rows, bad) {
  return rows.map(r => {
    if (!ran(r)) return r
    if (bad.has(answer(r))) return { ...r, state: 'bug' }
    return stopped(r) ? { ...r, state: 'none', why: REASON.threw(r.out.split('\n').find(l => l.startsWith(STOPPED)).slice(STOPPED.length)) } : { ...r, state: 'ok' }
  })
}

// What is worth doing next. groups: [{ major, rows }] already marked. newest is the highest major npm has.
export function next(groups, newest) {
  const top = groups.at(-1), story = life(top.rows)
  const ok = top.rows.findLast(r => r.state === 'ok'), healthy = ok?.v
  if (story.end === 'gone') {
    const gone = story.events.at(-1), start = story.events.findLast(e => e.kind !== 'gone').i
    // The answer before the bug is the one to come back to. Another one can be a new bug.
    const before = top.rows.slice(0, start).findLast(r => r.state === 'ok'), text = r => r.out + (r.hash ?? '')
    return { kind: 'update', since: top.rows[gone.i].v, sure: gone.sure, to: healthy, open: story.last < top.rows.length - 1, other: Boolean(before) && text(before) !== text(ok) }
  }
  if (story.end === 'clean' && groups.some(g => g.rows.some(r => r.state === 'bug'))) return { kind: 'clean', to: healthy, some: story.counts.none > 0 }
  if (story.end === 'alive') return top.major < newest ? { kind: 'newest', major: newest } : { kind: 'file' }
  return { kind: 'none' }
}
