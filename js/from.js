// The screen side of GitHub: an issue read into the form and the part under the sheet.
import { load } from './registry.js'
import { readIssue, packageOf, lineOn } from './issue.js'
import { fenced, best, readPaste } from './paste.js'
import { MARK } from './mark.js'
import { ISSUE, ERROR, GITHUB } from './words.js'
import { el } from './ui.js'

const SITE = 'https://issuetwin.pages.dev/'

// The issue the code in the field came from. pending means its day still picks the releases.
let from = null
export const current = () => from && { ...from }
export const restore = saved => { from = saved && { ...saved, pending: false } }
export const drop = () => { from = null }
const tell = () => { from.said.textContent = ISSUE.from(from) }

// An issue starts on the line that was newest on its day.
export function startLine(rows, releases, choose) {
  if (!from?.pending || releases !== 'newest') return
  const line = lineOn(rows, from.created)
  from.line = line === 'newest' ? null : line
  if (from.line) choose(from.line)
  tell()
}

// Somebody picked the releases, so the day of the issue no longer does.
export function picked() {
  if (!from) return
  from.pending = false
  from.line = null
  tell()
}

// Replacing everything in the field is new code and not the issue's. A line its day picked goes with it.
export function watch(area, releases) {
  let whole = false
  area.addEventListener('beforeinput', () => { whole = !area.selectionStart && area.selectionEnd === area.value.length })
  area.addEventListener('input', () => {
    if (!whole && area.value.trim()) return
    if (from?.line && releases.value === from.line) releases.value = 'newest'
    drop()
  })
}

// What the button says while a link to an issue is in the field.
export function reads(text) {
  const { issue } = readPaste(text)
  return issue && ISSUE.button(issue.number)
}

let readme, asked

// The bookmark is for dragging. The button for a README waits for a result.
export function setUp({ mark, said, button }) {
  mark.href = MARK
  mark.addEventListener('click', e => { e.preventDefault(); said.textContent = GITHUB.drag })
  readme = button
  asked = button.textContent
}

// hash is the link of the result, or null when there is none to give.
export function offerButton(tools) {
  readme.hidden = !tools?.hash
  if (tools?.hash) tools.bind(readme, asked, () => `[<img src="${SITE}img/run.png" width="232" height="40" alt="${GITHUB.see}">](${SITE}${tools.hash})`)
}

// Reads the issue and fills the form. Running it is a second press, because it is a stranger's code.
// form: { took, say, need, pkg, releases, put(pieces, at, about), offer(rows) }
export async function openIssue(link, signal, form) {
  const { took, say, need, pkg } = form
  drop()
  took.replaceChildren(ISSUE.reading(link.number))
  let issue, failed
  try {
    issue = await readIssue(link, { signal })
  } catch (e) {
    if (!signal.aborted && !ISSUE[e.code]) throw e
    failed = e
  }
  // Replaced means the form belongs to somebody else by now.
  if (signal.reason === 'replaced') return
  took.replaceChildren()
  if (signal.aborted) return
  if (failed) { say.textContent = ISSUE[failed.code](failed.until); return }
  const pieces = fenced(issue.body)
  if (!pieces.length) { say.textContent = ISSUE.noCode; return }
  const at = best(pieces, null)
  from = { ...link, created: issue.created, line: null, pending: form.releases.value !== 'all', said: el('span') }
  const { said } = from
  tell()
  pkg.value = ''
  form.put(pieces, at, i => el('span', {}, said, pieces.length > 1 ? ` ${ISSUE.piece(i + 1, pieces.length)}` : ''))

  let found, name
  try {
    name = await packageOf(link, pieces[at].pkgs, async (...asked) => found = await load(...asked), { signal })
    if (signal.aborted) return
    if (!name) { need.textContent = ISSUE.which; return pkg.focus() }
    pkg.value = name
    // The guess may have loaded it already.
    if (found?.name !== name) found = await load(name, { signal })
  } catch (e) {
    if (!signal.aborted && !ERROR[e.code]) throw e
    if (!signal.aborted) say.textContent = ERROR[e.code](name)
    return
  }
  if (!signal.aborted) form.offer(found.rows)
}
