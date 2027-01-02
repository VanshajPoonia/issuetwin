// Every sentence that depends on a result.
import { life, changes, update, answer } from './story.js'

export const REASON = {
  noBrowser: 'no browser build',
  gone: 'taken off npm',
  slow: 'not finished in 2 seconds',
  slowLoad: 'not loaded in 20 seconds',
  missing: 'jsDelivr does not have it',
  noPart: part => `it has no ${part}`,
  notBoolean: got => `gave ${got} and not true or false`,
  threw: msg => `threw an error: ${msg}`,
  flood: 'printed too much',
  manyNames: 'it gives out too many names to compare',
  network: 'the connection stopped'
}
export const STOPPED = 'Stopped: '
export const CUT = 'The output is longer than we show.'
export const RANDOM = 'This code gives a different answer each time.'
export const UNSEEN = "We can't say. We can't see inside this value."
export const NOTHING = 'Nothing printed'
export const RUNNING = 'Opening the jars'
export const EMPTY = { line: 'Fill in the package and the line first.', code: 'Paste your code first.', pkg: 'Type the name of the package. We found no import in your code.', have: 'Fill in the version you have first.' }
export const AGAIN = {
  stopped: 'Stopped while we ran it again to be sure. So we claim nothing yet.',
  network: 'The connection stopped while we ran it again to be sure. So we claim nothing yet.',
  busy: 'jsDelivr asked us to slow down while we ran it again to be sure. So we claim nothing yet.',
  slow: "We can't say. A release was too slow the second time.",
  gone: "We can't say. A release could not run the second time."
}
export const BUTTON = { stop: 'Stop', rest: 'Run the rest' }
export const ERROR = {
  unknown: name => `npm does not know “${name}”.`,
  badName: () => 'That is not a package name. Leave out versions and paths.',
  busy: () => 'npm asks us to slow down. Try again in a minute.',
  network: () => "We can't reach npm. Check your connection.",
  tooBig: () => 'This package is too big for a browser.',
  noStable: () => 'This package has no finished release yet.'
}

const plural = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`
export const progress = (done, total) => `${done} of ${total} releases`
export const many = total => total > 200 ? `${total} releases. This can take a few minutes.` : ''
export const couldNot = n => `${n} could not run`
export const NEWEST_UNKNOWN = v => `${v} is the newest release and it could not run. So we can't say for it.`
export const NO_MAJOR = major => `npm has no ${major}.x of this package.`

export function partial(end, why, done, total) {
  if (why === 'noBox') return "The closed box did not open, so nothing was run. Try again."
  if (why === 'busy') return `jsDelivr asks us to slow down. We stopped after ${done} of ${total} releases.`
  return `${why === 'network' ? 'The connection stopped' : 'Stopped'} after ${done} of ${total} releases. What you see is only that part.`
}

// The second run did not finish.
export const unsure = (end, why) => AGAIN[why === 'network' || why === 'busy' ? why : 'stopped']

export const typo = msg => {
  const what = String(msg ?? '').replace(/^SyntaxError: /, '')
  return `Your code has a typo${what && `: ${what}`}. We can run plain JavaScript only.`
}
export const refusal = ({ problem, what }) => problem === 'line' ? 'Leave the import out. The package is already there as m.'
  : problem === 'part' ? `We can't load ${what}. Check how it is written.`
    : `This code also needs ${what}. We can run one package at a time.`

const JAR = { bug: 'the bug is alive', ok: 'healthy', ran: 'it ran', none: 'could not run', wait: 'not run yet' }
export const jarText = (row, letter) => `${row.v}, ${letter ? `answer ${letter}` : JAR[row.state]}${row.deprecated ? ', deprecated' : ''}`

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const day = date => { const d = new Date(date); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` }

const SHORT = 'less than a month'
function age(from, to) {
  const a = new Date(from), b = new Date(to)
  const months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth() - (b.getUTCDate() < a.getUTCDate() ? 1 : 0)
  const parts = [[Math.floor(months / 12), 'year'], [months % 12, 'month']].filter(([n]) => n > 0).map(([n, unit]) => plural(n, unit))
  return parts.join(' and ') || SHORT
}

const backwards = rows => rows.some((r, i) => i > 0 && r.date && rows[i - 1].date && r.date < rows[i - 1].date)

const event = (e, v) => ({ born: `Born in ${v}.`, first: `First seen in ${v}.`, back: `Back ${e.sure ? 'in' : 'by'} ${v}.`, gone: `Gone ${e.sure ? 'in' : 'by'} ${v}.` })[e.kind]
const lives = story => story.events.filter(e => e.kind !== 'gone').length
const CANNOT = "This could not run in any release. So we don't know."

// part: the run began later than the first release, so nothing is said about all of them.
function sentence({ story, rows, major }, newest, part) {
  if (story.end === 'cannot') return CANNOT
  if (story.end === 'clean') {
    if (!story.counts.none) return part ? 'Healthy in every release we ran.' : `Healthy in every ${major}.x release.`
    return story.counts.ok === 1 ? 'Healthy in the 1 release that could run.' : `Healthy in all ${story.counts.ok} releases that could run.`
  }
  if (story.events.length > 5) return `It comes and goes. ${lives(story)} times in ${rows.length} releases.`
  const said = story.events.map(e => event(e, rows[e.i].v))
  if (story.end === 'alive') said.push(major < newest ? `Still alive in the newest ${major}.x.` : 'Still alive.')
  if (story.end === 'lastSeen') said.push(`Last seen in ${rows[story.last].v}. Newer releases could not run.`)
  return said.join(' ')
}

// The first and last day of one life. With two lives that are over, one range would read as the whole story, so none is given.
export function span({ story, rows }) {
  let start = null, end = null
  for (const e of story.events) if (e.kind === 'gone') end = e; else { start = e; end = null }
  if (!start || story.end === 'lastSeen' || (end && lives(story) > 1) || !rows[start.i].date || (end && !rows[end.i].date)) return null
  const from = rows[start.i].date
  // Releases before the first one seen could not run, so the life can be longer.
  const least = !start.sure && start.i > 0
  if (!end) return { from, least }
  const trusted = end.sure && (start.sure || start.kind === 'first')
  return { from, least, to: rows[end.i].date, whole: trusted && !backwards(rows) }
}

export function lived(group) {
  const found = span(group)
  if (!found) return null
  const { from, to, whole, least } = found
  if (!to) return `${least ? 'At least since' : 'Since'} ${day(from)}.`
  const range = `${day(from)} to ${day(to)}.`, long = age(from, to)
  return whole && !(least && long === SHORT) ? `${range} It lived for ${least ? 'at least ' : ''}${long}.` : range
}

const TWICE = 'It failed more than once. The cause can be a different one each time.'
export const NOTE = {
  by: 'Where it says “by” the release before could not run, so the exact one is not known.',
  twice: TWICE,
  again: `${TWICE} The answers below tell you more.`,
  order: 'Some releases came out in another order than their numbers.',
  left: n => n === 1 ? '1 test release was left out.' : `${n} test releases were left out.`,
  random: `${RANDOM} Take out the current date or the random part and run it again.`,
  unseen: 'Print the part you want to compare.',
  threw: 'Some releases threw an error, so we don\'t know about them.',
  bare: 'The code says true or false. We count false as the bug.'
}

// The key under the jars. The front page holds the same sentences.
export const KEY = "A beetle means the bug is there. An empty jar is healthy. A dashed jar could not run, so we don't know."

export const checked = (total, major, seconds) => `${plural(total, 'release')}${major === null ? '' : ` of ${major}.x`} checked in ${seconds} seconds.`

// Only a major whose end we know is counted.
function majorsSaid(stories, newest) {
  const sure = stories.filter(g => g.story.end !== 'cannot' && g.story.end !== 'lastSeen'), unknown = stories.length - sure.length
  const alive = sure.filter(g => g.story.end === 'alive').length
  // Only one line ever had it, so its own story says more than a count.
  const had = sure.filter(g => g.story.end !== 'clean')
  if (!unknown && !alive && had.length === 1) return sentence(had[0], newest)
  if (!unknown && !alive) return had.length ? `Gone from ${had.length === 2 ? 'both' : `all ${had.length}`} major versions that had it.` : `No bug seen in ${stories.length} major versions.`
  if (!alive) return `We can't say for ${unknown} of ${plural(stories.length, 'major version')}.`
  return `Alive in ${alive} of ${plural(sure.length, 'major version')}.${unknown ? ` We can't say for ${unknown} more.` : ''}`
}

// No claim about the releases is made while one still waits.
function unfinished(rows) {
  const waiting = rows.filter(r => r.state === 'wait').length
  return waiting ? partial('stopped', null, rows.length - waiting, rows.length) : ''
}

// groups: [{ major, rows }] with rows oldest first. left counts the test releases of those majors.
export function lifeWords({ groups, newest, left, want, seconds, told = false, part = false }) {
  const early = unfinished(groups.flatMap(g => g.rows))
  if (early) return { headline: early, lines: [], facts: [], notes: [] }
  const stories = groups.map(g => ({ ...g, story: life(g.rows) }))
  const rows = groups.flatMap(g => g.rows), one = stories.length === 1
  const count = state => rows.filter(r => r.state === state).length
  const headline = one ? sentence(stories[0], newest, part) : majorsSaid(stories, newest)
  const facts = [
    one ? lived(stories[0]) : null,
    `${checked(rows.length, one ? stories[0].major : null, seconds)} ${count('bug')} with the bug, ${count('ok')} ${told ? 'with another answer' : 'healthy'}, ${count('none')} could not run.`
  ].filter(Boolean)
  const notes = [
    stories.some(g => g.story.events.some(e => (e.kind === 'gone' || e.kind === 'back') && !e.sure)) && NOTE.by,
    stories.some(g => lives(g.story) > 1) && NOTE.again,
    stories.some(g => backwards(g.rows)) && NOTE.order,
    left > 0 && NOTE.left(left),
    want === 'true' && rows.some(r => r.threw === 'package') && NOTE.threw
  ].filter(Boolean)
  return { headline, lines: one ? [] : stories.map(g => `${g.major}.x: ${sentence(g, newest, part)}`), facts, notes }
}

export const letter = i => i < 26 ? String.fromCharCode(65 + i) : String(i + 1)

const times = n => n === 1 ? 'The answer changed once.' : `The answer changed ${n} times.`
const same = out => out.split('\n').some(l => l.startsWith(STOPPED)) ? 'Your code stops with the same error in every release that could run.' : 'Same answer in every release that could run.'
const answered = groups => !groups.length ? CANNOT : groups.length === 1 ? same(groups[0].out) : times(groups.length - 1)

// The same output has the same letter everywhere on the page. A story never crosses a major version.
export function changeWords({ groups, left, seconds }) {
  const rows = groups.flatMap(g => g.rows), one = groups.length === 1
  const early = unfinished(rows)
  if (early) return { headline: early, lines: [], parts: groups.map(() => []), letters: rows.map(() => ''), facts: [], notes: [] }
  const every = changes(rows)
  const names = new Map(every.groups.map(g => [g.key, letter(g.letter)]))
  const stories = groups.map(g => ({
    ...g,
    parts: changes(g.rows).groups.map((part, i, all) => {
      const from = g.rows[part.from].v, to = g.rows[part.to].v
      return {
        ...part,
        name: names.get(part.key),
        title: `${names.get(part.key)}. ${from === to ? from : `${from} to ${to}`}, ${plural(part.count, 'release')}`,
        between: i > 0 && !part.sure ? `Changed somewhere between ${g.rows[all[i - 1].to].v} and ${from}.` : ''
      }
    })
  }))
  const inside = stories.reduce((n, g) => n + Math.max(g.parts.length - 1, 0), 0)
  // Two values we cannot see into may differ though they look alike, so nothing is called the same.
  const blind = g => g.rows.some(r => r.unseen), cannot = !inside && rows.some(r => r.unseen)
  const headline = cannot ? UNSEEN : one ? answered(stories[0].parts) : inside ? times(inside) : every.kinds > 1 ? 'Same answer inside each major version.' : answered(every.groups.slice(0, 1))
  const none = rows.filter(r => r.state === 'none').length
  return {
    headline,
    lines: one ? [] : stories.map(g => `${g.major}.x: ${g.parts.length === 1 && blind(g) ? UNSEEN : answered(g.parts)}`),
    parts: stories.map(g => cannot ? g.parts.map(p => ({ ...p, title: '', between: '' })) : g.parts),
    letters: rows.map(r => cannot || r.out == null ? '' : names.get(answer(r))),
    facts: [`${checked(rows.length, one ? groups[0].major : null, seconds)}${none ? ` ${couldNot(none)}.` : ''}`],
    notes: [rows.some(r => r.unseen) && NOTE.unseen, groups.some(g => backwards(g.rows)) && NOTE.order, left > 0 && NOTE.left(left)].filter(Boolean)
  }
}

export const UPDATE = {
  missing: v => `npm has no ${v} of this package.`,
  lower: 'The new version must be higher than yours.',
  newest: 'You already have the newest one.',
  line: 'This must stay true',
  remove: n => `Remove line ${n}`
}

function verdict(rows) {
  const found = update(rows), v = i => rows[i].v
  if (found.verdict === 'unknown') return `Could not run on ${v(rows[0].state === 'ok' || rows[0].state === 'bug' ? rows.length - 1 : 0)}. We don't know.`
  if (found.verdict === 'same') return 'Still true.'
  if (found.verdict === 'stillFalse') return 'Was already false and still is.'
  if (found.verdict === 'fixed') return `Was false. True ${found.sure ? 'in' : 'by'} ${v(found.at)}.`
  return found.sure ? `Breaks in ${v(found.at)}.` : `Breaks between ${v(found.after)} and ${v(found.at)}.`
}

// Breaks lead, then what we could not run, then what was already false.
function judged(kinds) {
  const n = kinds.length, count = kind => kinds.filter(k => k === kind).length
  const breaks = count('breaks'), unknown = count('unknown'), was = count('stillFalse'), fixed = count('fixed')
  if (n === 1) {
    if (breaks) return 'This update breaks your line.'
    if (unknown) return "We can't say. Your line could not run."
    if (was) return 'Your line was already false on your version.'
    return fixed ? 'This update makes your line true.' : 'Your line stays true. We checked only this one.'
  }
  if (breaks) return `This update breaks ${breaks} of your ${n} lines.`
  if (unknown) return `We can't say. ${unknown} of your ${n} lines could not run.`
  if (was) return `${was} of your ${n} lines ${was === 1 ? 'was false before and still is' : 'were false before and still are'}.`
  if (fixed) return `Nothing breaks. ${fixed} of your ${n} lines ${fixed === 1 ? 'becomes' : 'become'} true.`
  return `All ${n} lines stay true. We checked only these.`
}

// lines: [{ rows }] with the version you have first and the one you want last.
export function updateWords({ lines, ran, left, seconds }) {
  const headline = judged(lines.map(l => update(l.rows).verdict))
  return {
    headline,
    lines: lines.map(l => verdict(l.rows)),
    facts: [checked(ran, null, seconds)],
    notes: [left > 0 && NOTE.left(left)].filter(Boolean)
  }
}

export const LINK = {
  shared: 'Somebody sent you this code. Read it first. It runs only when you press the button.',
  issue: 'This link opens an issue from GitHub. The button reads its code. Nothing runs before you press it again.',
  hidden: 'This link holds hidden characters, so we did not open it.',
  bad: 'This link is broken.'
}
export const NEXT = {
  update: ({ since, to, sure, open, other }, major) => other ? `The answer you marked is gone ${sure ? 'in' : 'by'} ${since}. It gives another answer now, so check that it is right.`
    : open ? `It is gone ${sure ? 'in' : 'by'} ${since}. Releases after ${to} could not run, so we can't say for them.`
    : since === to ? `It is gone ${sure ? 'in' : 'by'} ${to}. Update to get rid of it.`
    : `It is gone ${sure ? 'since' : 'by'} ${since}. The newest ${major}.x is ${to} and it is healthy.`,
  clean: ({ to, some }, major) => `${some ? `We did not see it in any ${major}.x that could run.` : `${major}.x never had it.`} The newest one we ran is ${to}.`,
  install: 'Copy the install command',
  alive: v => `It is still there in ${v}, the newest release.`,
  open: repo => `Open a new issue at ${repo}`,
  opens: 'GitHub opens with the text filled in. You read it and send it yourself. A press copies the text too, in case GitHub shows an empty page.',
  long: 'The text is too long for a link. A press copies it, so paste it there.',
  look: 'See if somebody filed it already',
  secret: 'Can this bug be used to attack people? Then don\'t file it in public. Report it on the Security page of the repo.',
  noRepo: 'npm names no GitHub page for the bugs of this package. Copy the text and file it there.',
  major: n => `This is the newest release of an older line. The package is at ${n}.x now.`,
  runMajor: n => `Run it on ${n}.x too`,
  same: 'You can run it on the other lines too.',
  runAll: n => `Run it on all ${n} releases`,
  which: 'Which answer is the bug?',
  only: 'Is this answer the bug?',
  mark: 'This is the bug',
  unmark: 'Not the bug',
  every: n => n === 1 ? 'See the answer' : n === 2 ? 'See both answers' : `See all ${n} answers`
}
export const REPAIR = {
  silent: 'Your code printed nothing.',
  silentWhy: 'So there is nothing to compare. Add console.log at the end with the value you want to see.',
  print: name => `Print ${name} at the end`,
  bare: name => `${name} is not defined.`,
  bareWhy: (name, pkg) => `Your code uses ${name} without an import. Does it come from ${pkg}?`,
  add: (name, pkg) => `Add import { ${name} } from '${pkg}'`
}
export const PASTE = {
  took: (i, n) => n === 1 ? 'We took the code out of your text.' : `We took piece ${i} of ${n} out of your text.`,
  other: 'Take the next piece',
  back: 'Put my text back',
  noCode: 'We found no code in this text. Paste the code itself.',
  address: 'That is an address and not code. Paste the code itself.',
  pkg: pkg => `Now paste code that uses ${pkg}.`
}
const clock = date => {
  const d = new Date(Math.ceil(date / 60000) * 60000)
  return [d.getHours(), d.getMinutes()].map(n => String(n).padStart(2, '0')).join(':')
}

// An issue read from GitHub. The errors are named like the codes of js/issue.js.
export const ISSUE = {
  button: n => `Read issue ${n}`,
  reading: n => `Reading issue ${n}`,
  from: ({ owner, repo, number, created, line }) => [`Issue ${number} of ${owner}/${repo}, from ${day(created)}.`, line && `We start with ${line}.x, the newest line on that day.`, 'Read the code, then run it.'].filter(Boolean).join(' '),
  piece: (i, n) => `This is piece ${i} of ${n} in it.`,
  gone: () => 'GitHub does not show this issue. It can be private, moved or gone. Paste its text instead.',
  limit: until => `GitHub lets one network read 60 issues an hour without an account. That is used up until ${clock(until)}. Paste the text instead.`,
  busy: () => 'GitHub did not give the issue just now. Try again in a minute or paste its text.',
  network: () => "We can't reach GitHub. Paste the text instead.",
  tooBig: () => 'This issue is too big to read. Paste the code you want to run.',
  noCode: 'We found no code in this issue that we can run. Code in the comments is not read. Paste the code you want to run.',
  which: 'Which package is it? The issue does not say.',
  back: n => `Copy and open issue ${n}`,
  send: 'Paste it at the bottom of the issue. We send nothing.'
}
// "Use it from GitHub", under the sheet.
export const GITHUB = { drag: 'Drag it up to your bookmarks. Pressing it here does nothing.', see: 'See it run' }
export const title = (story, rows) => {
  const e = story.events.findLast(e => e.kind !== 'gone')
  return e.kind !== 'first' && e.sure ? `Works in ${rows[e.i - 1].v}, broken since ${rows[e.i].v}` : `Broken in ${rows[e.i].v} and newer`
}
export const ASK = '<!-- Add one sentence about what you expected. -->'
export const AFTER = {
  issue: 'Copy as a comment', link: 'Copy the link', picture: 'Download the picture', copied: 'Copied', here: 'Copy it from here',
  test: 'Download a test', testHelp: 'For node:test. We did not run it in Node.'
}
// The first line of the downloaded test.
export const TEST = (good, bad) => bad ? `// ${good ? `Passes in ${good} and fails` : 'Fails'} in ${bad}, as IssueTwin ran it in a browser.` : ''
export const fold = (n, from, to) => `Show ${n} more jars, from ${from.split(',')[0]} to ${to.split(',')[0]}`
export const more = n => `and ${n} more`
export const lineNumber = (i, said) => `Line ${i + 1}: ${said}`

// A fence one backtick longer than any run of backticks inside.
export function fence(text, kind = '') {
  const ticks = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map(m => m[0].length + 1)))
  return `${ticks}${kind}\n${text}\n${ticks}`
}

export function runOn(agent, zone, date) {
  const found = /(?:Edg|Firefox|Chrome)\/(\d+)|Version\/(\d+).*Safari/.exec(agent)
  const name = /Edg\//.test(agent) ? 'Edge' : /Firefox\//.test(agent) ? 'Firefox' : /Chrome\//.test(agent) ? 'Chrome' : 'Safari'
  const browser = found ? `${name} ${found[1] ?? found[2]}` : 'a browser'
  return `Run in ${browser}, time zone ${zone}, ${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}.`
}

// parts: the answers of "where it changed". link is null on localhost.
export function issueText({ headline, lines = [], parts = [], facts, notes, code, run, link }) {
  return [
    `**${headline}**`,
    ...lines,
    ...parts.flatMap(p => [p.title, p.between, fence(p.out), p.cut ? CUT : '']),
    ...facts,
    ...notes,
    fence(code, 'js'),
    run,
    link
  ].filter(Boolean).join('\n\n')
}

// What the right side shows before the first run. The states come from our checked file.
export const SAMPLE = {
  life: 'For example, one lodash bug',
  update: (from, to) => `For example, lodash ${from} to ${to}`,
  project: n => `The ${n} bugs we know`,
  all: 'See all of them',
  seen: (bad, ran) => `Seen in ${bad} of the ${ran} releases that could run`
}

const CANNOT_READ = 'We can read package.json, package-lock.json, yarn.lock and pnpm-lock.yaml.'
export const PROJECT = {
  states: {
    lives: 'The bug is alive in it.',
    mayLive: 'Your file allows releases with the bug. Paste the lockfile to know.',
    listed: 'Our line passes here, but the report still lists this release. Read it.',
    unknown: "Our line can't run on it. Read the report.",
    notChecked: 'Newer than our list, or not checked yet.',
    healthy: 'This bug is not in it.'
  },
  problems: { empty: CANNOT_READ, unknown: `We can't read this file yet. ${CANNOT_READ}`, broken: 'This file is cut off or broken.', tooBig: 'This file is too big. We read up to 10 MB.' },
  noList: 'We could not load our list. Reload the page.',
  report: 'The report',
  here: 'Run it here',
  checkedOn: date => `Checked on ${day(date)}`,
  holds: bugs => {
    const names = [...new Set(bugs.map(b => b.pkg))]
    const said = names.length > 3 ? `${names.length} packages` : [names.slice(0, -1).join(', '), names.at(-1)].filter(Boolean).join(' and ')
    return `It holds ${plural(bugs.length, 'bug')} in ${said}.`
  }
}

// The pages of known bugs, written by tools/pages.mjs.
export const BUGS = {
  title: 'Known bugs',
  lead: "Our list is small. We ran each bug on the finished releases of its package. The longest life comes first. Where we can't say how long, it comes last.",
  source: 'The source',
  count: n => plural(n, 'known bug'),
  line: 'The line we ran',
  m: pkg => `The package ${pkg} is there as m.`,
  run: 'Run it yourself',
  rest: n => n === 1 ? 'See the other major version' : `See the ${n} other major versions`,
  listed: (from, fixed) => `Our line passes from ${from}, but the report still lists releases before ${fixed}. Read it.`,
  only: 'This is what one line showed. It says nothing about other bugs.',
  off: pkg => `${pkg} is no longer on npm, so it can't be run here now.`
}

// Which of our known bugs are in the packages found. Nothing is said about the ones we don't find.
const counted = hits => {
  const of = (...states) => new Set(hits.filter(h => states.includes(h.state)).map(h => h.entry.id)).size
  return { lives: of('lives'), may: of('mayLive'), open: of('listed', 'unknown', 'notChecked') }
}
export function knownWords(hits) {
  const { lives, may, open } = counted(hits)
  return lives ? `${plural(lives, 'known bug')} ${lives === 1 ? 'lives' : 'live'} in your project.`
    : may ? `${plural(may, 'known bug')} may live in your project.`
      : open ? `We can't say for ${plural(open, 'known bug')}. Read what we found.` : ''
}
export function rowBugs(hits) {
  const { lives, may, open } = counted(hits)
  return lives ? plural(lives, 'known bug') : may ? `${plural(may, 'known bug')} may be in it.` : open ? `We can't say for ${plural(open, 'known bug')}.` : ''
}

// My project: what updating breaks. A row that did not run in both releases says what is unknown.
export const PACKAGES = {
  see: 'npm and jsDelivr see which packages you ask for.',
  will: n => n === 1 ? 'We will ask for this name. Press it to leave it out.' : `We will ask for these ${n} names. Press one to leave it out.`,
  none: 'You left every name out, so there is nothing to ask for.',
  leave: name => `Leave out ${name}`,
  readFirst: 'These are the names we will ask for. Read them, then press again.',
  notAsked: names => `Not asked for: ${names.join(', ')}. They don't come from npm or we can't tell which release you have.`,
  over: n => `We check 60 at most. ${n} more ${n === 1 ? 'is' : 'are'} not asked for.`,
  manifest: 'Paste your package.json too, so we know which packages are yours.',
  notManifest: 'The second file is not a package.json.',
  noDeps: 'This file names no package of yours.',
  running: 'Checking your packages',
  progress: (done, total) => `${done} of ${total} checked`,
  stopped: {
    npm: 'npm asks us to slow down.',
    jsdelivr: 'jsDelivr asks us to slow down.',
    network: 'The connection stopped.',
    noBox: 'The closed box did not open, so nothing was run. Try again.'
  },
  line: 'Check a line',
  names: n => `See all ${n} names`,
  unread: n => `We could not read ${n} ${n === 1 ? 'entry' : 'entries'}.`,
  from: 'Where a row says from, we took the oldest release your range allows. A lockfile shows the one you have.',
  main: 'We compare what each package itself gives out. A name can have moved to a part of the package. A name counts as there if the default export still has it.',
  close: 'A name that stays can still behave in another way. Only running your own code shows that.',
  deep: 'Known bugs in the rest of your file',
  noImport: 'We found no import of these packages in your code.'
}

const NPM = {
  unknown: 'npm does not know it.',
  badName: 'That is not a package name.',
  busy: 'npm did not answer.',
  network: "We can't reach npm.",
  tooBig: 'It is too big to read in a browser.',
  noStable: 'It has no finished release yet.'
}

export function rowSaid({ dep, have, want, state, why, gone }) {
  const name = dep.name, from = dep.version ? '' : 'from '
  if (state === 'wait') return `${name}, not checked yet.`
  if (state === 'npm') return `${name}. ${NPM[why]}`
  if (state === 'unfit') return `${name}. npm has no finished release that fits ${dep.range}.`
  if (state === 'missing') return `${name}. npm has no ${have} of it.`
  if (state === 'newest') return `${name}, ${from}${have}. You have the newest one.`
  if (state === 'ahead') return `${name}, ${from}${have}. You have a test release. No finished release is newer.`
  const span = `${name}, ${from}${have} to ${want}.`
  if (state === 'gone') return `${span} ${gone.length === 1 ? '1 name is gone.' : `${gone.length} names are gone.`}`
  if (state === 'same') return `${span} Nothing is gone.`
  if (state === 'bare') return `${span} It gives out no names, so there is nothing to compare.`
  const failed = why.every(w => w === REASON.noBrowser) ? 'Could not run in a browser.'
    : `Could not compare.${[have, want].map((v, i) => why[i] ? ` ${v}: ${why[i]}.` : '').join('')}`
  return `${span} ${failed} We don't know what is gone.`
}

const UNSURE = ['npm', 'unfit', 'missing', 'bare', 'ahead']

export function packagesSaid(rows) {
  const count = (...states) => rows.filter(r => states.includes(r.state)).length
  const total = rows.length, done = total - count('wait')
  const gone = count('gone'), same = count('same'), newest = count('newest'), stuck = count('stuck'), unsure = count(...UNSURE)
  const rest = [
    same && `${same} ${same === 1 ? 'loses' : 'lose'} nothing.`,
    newest && `${newest} ${newest === 1 ? 'has' : 'have'} the newest release already.`,
    stuck && `${stuck} could not run.`,
    unsure && `We can't say for ${unsure}.`
  ].filter(Boolean)
  if (done < total) {
    const said = [gone && `${gone} ${gone === 1 ? 'loses' : 'lose'} names.`, ...rest].filter(Boolean).join(' ')
    return { headline: `${done} of ${total} checked.`, facts: said ? [said] : [] }
  }
  // Nothing found is only worth saying when every package could be compared.
  const lead = (gone || !(stuck + unsure)) && `${gone} of ${plural(total, 'package')} ${gone === 1 || total === 1 ? 'loses' : 'lose'} names.`
  return { headline: [lead, ...rest].filter(Boolean).join(' '), facts: [] }
}

// hits: gone names your import lines ask for. whole: your code takes the package all at once.
export function usedSaid({ pkg, hits, whole, imported }) {
  if (hits.length) return `Your code uses ${hits.length} of them: ${hits.join(', ')}.${whole ? ` It also takes all of ${pkg} at once, so there can be more.` : ''}`
  if (whole) return `Your code takes all of ${pkg} at once, so we can't see which names it uses.`
  return imported ? 'Your import lines name none of them.' : ''
}
