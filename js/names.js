// The names a package gives out in two releases, and the ones your import lines ask for.
import { startRun } from './engine.js'
import { bare } from './imports.js'

export function compareNames(a, b) {
  const old = new Set(a), now = new Set(b)
  return { gone: a.filter(n => !now.has(n)), added: b.filter(n => !old.has(n)) }
}

// Both releases together in the closed box. A side that did not run is null, with why in reasons.
export async function names({ pkg, releases }, signal) {
  const rows = releases.map(v => ({ v, state: 'wait' }))
  const run = startRun({ pkg, rows, kind: 'names', onRow: (i, result) => Object.assign(rows[i], result), onCount: () => {} })
  signal.addEventListener('abort', run.stop)
  if (signal.aborted) run.stop()
  const { end, why } = await run.finished
  signal.removeEventListener('abort', run.stop)
  return { end, why, got: rows.map(r => r.names ?? null), reasons: rows.map(r => r.why ?? '') }
}

// import x, * as x and { a as b } from 'x', and the same with export.
const STATEMENT = /\b(?:import|export)\b\s*(?:type\s+)?([\w$]+\s*,?\s*)?(\*(?:\s*as\s+[\w$]+)?|\{[^{}]*\})?\s*from\s*['"]([^'"\n]+)['"]/g
const SIDE = /\bimport\s*['"]([^'"\n]+)['"]/g
// require('x') and import('x'), with what is taken out of it.
const CALL = /(?:\{([^{}]*)\}\s*=\s*(?:await\s+)?)?\b(?:require|import)\s*\(\s*(['"`])([^'"`\n]+)\2\s*\)(?:\s*\.\s*([\w$]+))?/g

// For each spec the names its import lines ask for. whole: the package is taken all at once, so more may be used.
export function usedNames(code) {
  // Long runs of spaces would make the patterns below slow.
  const clean = bare(code).replace(/\s{2,}/g, s => s.includes('\n') ? '\n' : ' '), found = new Map()
  const of = spec => found.get(spec) ?? found.set(spec, { names: new Set(), whole: false }).get(spec)
  const add = (use, name) => {
    use.names.add(name)
    if (name === 'default') use.whole = true
  }
  const listed = (use, list, rename) => {
    for (const item of list.split(',')) {
      const name = item.trim().replace(/^type\s+/, '').split(rename)[0].trim()
      if (name.startsWith('...')) use.whole = true
      else if (name) add(use, name)
    }
  }
  for (const [, def, rest, spec] of clean.matchAll(STATEMENT)) {
    const use = of(spec)
    if (def) add(use, 'default')
    if (rest?.startsWith('*')) use.whole = true
    else if (rest) listed(use, rest.slice(1, -1), /\s+as\s+/)
  }
  for (const [, spec] of clean.matchAll(SIDE)) of(spec)
  for (const [, taken, , spec, member] of clean.matchAll(CALL)) {
    const use = of(spec)
    if (member && member !== 'then') add(use, member)
    else if (taken !== undefined) listed(use, taken, /\s*[:=]/)
    else use.whole = true
  }
  return found
}
