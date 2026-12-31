// Makes pasted code runnable against one release: imports of the chosen package become plain constants.
const NAME = /^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/i
export const goodName = s => s.length <= 214 && NAME.test(s)

const bare = code => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;])\/\/.*$/gm, '$1')
const IMPORT = /^[ \t]*import\s+(?!\()(?:([\w$]+)\s*,?\s*)?(?:\*\s+as\s+([\w$]+)|\{([^}]*)\})?\s*(?:from\s*)?(['"])([^'"\n]+)\4[ \t]*;?/gm

// A semicolon at the end of the one line, before a comment too.
const ENDING = /;[;\s]*(?=$|\/\/[^'"`]*$)/

// Returns { code } or { problem: 'part' | 'other' | 'dynamic' | 'line', what }. line is the one line field.
export function prepare(source, pkg, line = false) {
  const clean = bare(source), heads = []
  if (/\bimport\s*\(/.test(clean)) return { problem: 'dynamic', what: 'import()' }
  const specs = [...clean.matchAll(IMPORT)].map(x => x[5]).concat([...clean.matchAll(/\brequire\s*\(\s*(['"`])([^'"`]+)\1/g)].map(x => x[2]))
  const odd = specs.find(s => s !== pkg)
  if (odd) return { problem: odd.startsWith(pkg + '/') ? 'part' : 'other', what: odd }
  if (line && clean.search(new RegExp(IMPORT, 'm')) >= 0) return { problem: 'line' }
  const code = (line ? source.replace(ENDING, '') : source).replace(IMPORT, (all, def, star, named, q, spec) => {
    if (spec !== pkg || def === 'type') return spec === pkg ? '' : all
    if (def && def !== 'm') heads.push(`const ${def} = m;`)
    if (star) heads.push(`const ${star} = __all;`)
    if (named !== undefined) heads.push(`const {${named.split(',').filter(n => n.trim() && !/^\s*type\s/.test(n)).map(n => n.replace(/\s+as\s+/, ': ')).join(',')}} = __all;`)
    return ''
  }).replace(/^([ \t]*)export\s+(?:default\s+)?/gm, '$1')
  return { code: heads.join(' ') + '\n' + code }
}
