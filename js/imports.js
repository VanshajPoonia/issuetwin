// Makes pasted code runnable against one release: imports of the chosen package become plain constants.
const NAME = /^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/i
export const goodName = s => s.length <= 214 && NAME.test(s)

export const bare = code => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;])\/\/.*$/gm, '$1')
export const IMPORT = /^[ \t]*import\s+(?!\()(?:([\w$]+)(?:\s*,)?\s*)?(?:(?:\*\s+as\s+([\w$]+)|\{([^}]*)\})\s*)?(?:from\s*)?(['"])([^'"\n]+)\4[ \t]*;?/gm

// A semicolon at the end of the one line, before a comment too.
const ENDING = /;[;\s]*(?=$|\/\/[^'"`]*$)/

// A part of the package, such as dayjs/plugin/utc. Plain folders and names only.
const PART = /^(?!.*(?:^|\/)\.{1,2}(?:\/|$))[\w.~-]+(?:\/[\w.~-]+)*$/

// Returns { code, parts } or { problem: 'part' | 'other' | 'dynamic' | 'line', what }. line is the one line field.
export function prepare(source, pkg, line = false) {
  const clean = bare(source), heads = []
  if (/\bimport\s*\(/.test(clean)) return { problem: 'dynamic', what: 'import()' }
  const specs = [...clean.matchAll(IMPORT)].map(x => x[5]).concat([...clean.matchAll(/\brequire\s*\(\s*(['"`])([^'"`]+)\1/g)].map(x => x[2]))
  const sub = s => s.startsWith(`${pkg}/`) ? s.slice(pkg.length + 1) : null
  const odd = specs.find(s => s !== pkg && !PART.test(sub(s) ?? ''))
  if (odd) return { problem: sub(odd) === null ? 'other' : 'part', what: odd }
  const parts = [...new Set(specs.map(sub).filter(s => s !== null))]
  if (line && clean.search(new RegExp(IMPORT, 'm')) >= 0) return { problem: 'line' }
  const code = (line ? source.replace(ENDING, '') : source).replace(IMPORT, (all, def, star, named, q, spec) => {
    if (def === 'type') return ''
    const at = parts.indexOf(sub(spec)), one = at < 0 ? 'm' : `__parts[${at}].m`, whole = at < 0 ? '__all' : `__parts[${at}].all`
    if (def && !(def === 'm' && at < 0)) heads.push(`const ${def} = ${one};`)
    if (star) heads.push(`const ${star} = ${whole};`)
    if (named !== undefined) heads.push(`const {${named.split(',').filter(n => n.trim() && !/^\s*type\s/.test(n)).map(n => n.replace(/\s+as\s+/, ': ')).join(',')}} = ${whole};`)
    return ''
  }).replace(/^([ \t]*)export\s+(?:default\s+)?/gm, '$1')
  return { code: heads.join(' ') + '\n' + code, parts }
}
