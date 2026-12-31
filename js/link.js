// The share link. Everything sits after # so no server ever sees it.
import { goodName } from './imports.js'
import { parse } from './versions.js'

const LIMIT = 6000
const HIDDEN = /[\p{Default_Ignorable_Code_Point}\p{Bidi_Control}\p{Cf}\p{Zl}\p{Zp}]|(?![\t\n\r])\p{Cc}/u
// Emoji are built with joiners that would otherwise count as hidden.
const hidden = text => HIDDEN.test(text.replace(/\p{RGI_Emoji}/gv, ''))

export function write({ see, way, pkg, major, from, to, want, codes }) {
  const fields = see === 'life' ? { see, way, pkg, major, ...way === 'true' ? { want } : {} } : { see, pkg, from, to }
  const query = new URLSearchParams(fields)
  for (const code of codes) query.append('code', code)
  const hash = `#${query}`
  return hash.length > LIMIT ? null : hash
}

export function readLink(hash) {
  const query = new URLSearchParams(hash.replace(/^#/, ''))
  if (!query.has('pkg') && !query.has('code')) return null
  if ([...query.values()].some(hidden)) return { problem: 'hidden' }
  const see = query.get('see'), pkg = query.get('pkg') ?? '', codes = query.getAll('code')
  const bad = { problem: 'bad' }
  if (!goodName(pkg) || !codes.length || codes.some(c => !c.trim())) return bad
  if (see === 'life') {
    const way = query.get('way'), major = query.get('major') ?? 'newest', want = query.get('want') ?? 'true'
    if (!['true', 'changes'].includes(way) || !/^(newest|all|\d{1,6})$/.test(major) || !['true', 'throws', 'runs'].includes(want) || codes.length !== 1) return bad
    return { see, way, pkg, major, want, codes }
  }
  const from = query.get('from') ?? '', to = query.get('to') ?? ''
  if (see !== 'update' || !parse(from) || (to && !parse(to)) || codes.length > 5) return bad
  return { see, pkg, from, to, codes }
}
