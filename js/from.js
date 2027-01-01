// The screen side of starting from an issue. js/issue.js asks, this fills the form.
import { load } from './registry.js'
import { readIssue, packageOf } from './issue.js'
import { fenced, best, readPaste } from './paste.js'
import { ISSUE, ERROR } from './words.js'

// What the button says while a link to an issue is in the field.
export function reads(text) {
  const { issue } = readPaste(text)
  return issue && ISSUE.button(issue.number)
}

// Reads the issue and fills the form. Running it is a second press, because it is a stranger's code.
// form: { took, say, need, pkg, put(pieces, at, about), offer(rows) }
export async function openIssue(link, signal, form) {
  const { took, say, need, pkg } = form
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
  const at = best(pieces, null), said = ISSUE.from(link, issue.created)
  pkg.value = ''
  form.put(pieces, at, i => pieces.length > 1 ? `${said} ${ISSUE.piece(i + 1, pieces.length)}` : said)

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
