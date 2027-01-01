// What a finished run hands on to others.
import { life } from './story.js'
import { auto } from './verdict.js'
import { testFile } from './testfile.js'

// The last healthy release and the first bad one, of the newest line.
function ends(groups) {
  const rows = groups.at(-1).rows, story = life(rows), start = story.events.findLast(e => e.kind !== 'gone')
  if (!start) return {}
  return { good: rows.slice(0, start.i).findLast(r => r.state === 'ok') ?? rows.find(r => r.state === 'ok'), bad: rows[start.i] }
}

// For the report: what those two releases printed.
export function sides(groups, bad) {
  if (!bad) return []
  const { good, bad: first } = ends(groups)
  return [good, first].filter(Boolean).map(r => ({ title: `${r.v} gives`, out: r.out, cut: r.cut }))
}

// 'D. 1.9.1 to 1.11.17, 25 releases' and the same letter in two other lines read as one title.
export const merged = parts => [parts[0].title, ...parts.slice(1).map(p => p.title.replace(/^\S+ /, ''))].join(' and ')

// A test asks for true, so it only says what the page says where false alone is the bug.
export function testFor({ pkg, source, want, rows }, marked, bad) {
  if (want !== 'true' || bad?.size !== 1 || !bad.has('false') || !auto(rows)) return null
  const { good, bad: first } = ends(marked)
  const text = testFile({ pkg, source, good: good?.v, bad: first?.v })
  return text && { text, name: `issuetwin-${pkg.replace(/^@/, '').replace('/', '_')}.test.mjs` }
}
