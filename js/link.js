// The share link. Everything sits after # so no server ever sees it.
import { goodName } from './imports.js'
import { issueAt } from './paste.js'
import { parse } from './versions.js'

export const SITE = 'https://issuetwin.pages.dev/'
const LIMIT = 6000
const HIDDEN = /[\p{Default_Ignorable_Code_Point}\p{Bidi_Control}\p{Cf}\p{Zl}\p{Zp}]|(?![\t\n\r])\p{Cc}/u
// Emoji are built with joiners that would otherwise count as hidden.
const hidden = text => HIDDEN.test(text.replace(/\p{RGI_Emoji}/gv, ''))

// A short name for one answer, so a link can say which answer is the bug without carrying it.
export function digest(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (const c of text) { a = Math.imul(a ^ c.codePointAt(0), 2654435761); b = Math.imul(b ^ c.codePointAt(0), 1597334677) }
  return ((a ^ a >>> 15) >>> 0).toString(36) + ((b ^ b >>> 13) >>> 0).toString(36)
}

export function write({ see, way, pkg, major, from, to, want, codes, bug = [] }) {
  if (bug.length > 20) return null
  const fields = see === 'life' ? { see, way, pkg, major, ...way === 'true' ? { want } : {} } : { see, pkg, from, to }
  const query = new URLSearchParams(fields)
  for (const code of codes) query.append('code', code)
  if (see === 'life' && bug.length) query.append('bug', bug.join('.'))
  const hash = `#${query}`
  return hash.length > LIMIT ? null : hash
}

// A changed address or the bookmark brings an issue or a text, never a ready form.
function brought(query, hash) {
  const see = query.get('see'), issue = query.get('issue'), text = query.get('text')
  if (see !== 'life' || hash.length > LIMIT || query.has('pkg') || query.has('code') || (issue !== null && text !== null)) return null
  if (text !== null) return text.trim() ? { see, text } : null
  const [owner, repo, number, ...more] = issue.split('/'), at = !more.length && issueAt(owner, repo, number)
  return at ? { see, issue: at } : null
}

export function readLink(hash) {
  const query = new URLSearchParams(hash.replace(/^#/, '')), outside = query.has('issue') || query.has('text')
  if (!query.has('pkg') && !query.has('code') && !outside) return null
  if ([...query.values()].some(hidden)) return { problem: 'hidden' }
  if (outside) return brought(query, hash) ?? { problem: 'bad' }
  const see = query.get('see'), pkg = query.get('pkg') ?? '', codes = query.getAll('code')
  const bad = { problem: 'bad' }
  if (!goodName(pkg) || !codes.length || codes.some(c => !c.trim())) return bad
  if (see === 'life') {
    const way = query.get('way'), major = query.get('major') ?? 'newest', want = query.get('want') ?? 'true'
    if (!['true', 'changes'].includes(way) || !/^(newest|all|\d{1,6})$/.test(major) || !['true', 'throws', 'runs'].includes(want) || codes.length !== 1) return bad
    const bug = query.get('bug') ?? ''
    if (!/^(?:[0-9a-z]{2,16}(?:\.[0-9a-z]{2,16}){0,19})?$/.test(bug)) return bad
    return { see, way, pkg, major, want, codes, ...bug ? { bug: bug.split('.') } : {} }
  }
  const from = query.get('from') ?? '', to = query.get('to') ?? ''
  if (see !== 'update' || !parse(from) || (to && !parse(to)) || codes.length > 5) return bad
  return { see, pkg, from, to, codes }
}
