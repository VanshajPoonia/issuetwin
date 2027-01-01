// What the command and the Action say, and how a result is written out.
export const FORM = 'node bin/issuetwin.mjs <package> <file or -> [--releases all|4] [--from 4.16.6] [--json]'
export const USAGE = `Which release broke it? Runs your code on the releases of an npm package, in the closed box of the page.

${FORM}

--releases  every release, or one major. Without it the newest major.
--from      every release from this one up to the newest.
--json      one object instead of lines.

Exit 0: no bug in the newest release, or the same answer. 1: the bug is alive, or the answer changed.
2: wrong input. 3: we can't tell: no Chrome, no connection or nothing could run.`

export const STOP = {
  noChrome: 'No Chrome, Edge or Brave found. Set CHROME_PATH to one.',
  start: 'Chrome did not start.',
  closed: 'Chrome closed before the run was over.',
  timeout: 'Stopped after 10 minutes. So we claim nothing.',
  stopped: 'Stopped before the run was over. So we claim nothing.',
  failed: what => `The run failed: ${what}`
}
export const NO_FILE = file => `We can't read ${file}.`
export const TOO_BIG = 'This code is too long. We read up to 200000 characters.'
export const MOST_CODE = 200000

// Control characters from a release could move the cursor or hide text in a terminal.
export const clean = text => text.replace(/[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/gu, ' ')
const HIDDEN = /[\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g

const short = text => {
  const line = text.replace(/\s*[\r\n]+\s*/g, ' ')
  return line.length > 100 ? `${line.slice(0, 100)}…` : line
}
export const answerLine = a => `${a.from === a.to ? a.from : `${a.from} to ${a.to}`}, ${a.count} ${a.count === 1 ? 'release' : 'releases'}: ${short(a.output)}${a.bug ? ' (the bug)' : ''}`

// The lines about a result: the headline, one for each answer and how many could not run.
export const said = r => [r.headline, ...r.lines, ...r.answers.map(answerLine), r.couldNotRun.length ? `${r.couldNotRun.length} could not run.` : null].filter(Boolean)

export const plain = r => [...said(r), r.link].filter(Boolean).map(clean).join('\n')

// The fields keep these names. New ones may come.
export function json(r, version) {
  const { exit, package: pkg, releases, end, headline, lines, bug, answers, couldNotRun, next, link } = r
  const all = { tool: 'issuetwin', version, package: pkg, releases, end, headline, lines, bug, answers, couldNotRun, next, link }
  return JSON.stringify(all, null, 1).replace(HIDDEN, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
}
