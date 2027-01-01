// Reads whatever was pasted: code, the text of an issue, or an address. Pure, nothing is run here.
import { goodName } from './imports.js'

const LIMIT = 200e3
const NODE = new Set(['assert', 'buffer', 'child_process', 'cluster', 'crypto', 'dns', 'events', 'fs', 'http', 'http2', 'https', 'module', 'net', 'os', 'path', 'perf_hooks', 'process', 'querystring', 'readline', 'stream', 'string_decoder', 'timers', 'tls', 'tty', 'url', 'util', 'v8', 'vm', 'worker_threads', 'zlib'])
const CODE = new Set(['', 'js', 'javascript', 'mjs', 'cjs', 'jsx', 'node', 'ts', 'typescript', 'tsx'])
const ISSUE = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w-]+)\/([\w.-]+)\/issues\/(\d+)(?:[/?#]\S*)?$/i
const NPM = /^(?:https?:\/\/)?(?:www\.)?npmjs\.com\/package\/((?:@[^/\s]+\/)?[^/\s?#]+)(?:\/v\/([^/\s?#]+))?(?:[/?#]\S*)?$/i
const SPEC = /\bfrom\s*(['"])([^'"\n]+)\1|\bimport\s*(['"])([^'"\n]+)\3|\brequire\s*\(\s*(['"`])([^'"`\n]+)\5\s*\)/g

// 'dayjs/plugin/utc' belongs to dayjs, '@a/b/c' to @a/b. Files and parts of Node belong to nobody.
export function owner(spec) {
  if (/^[./#]|^node:|^https?:/.test(spec)) return null
  const name = spec.split('/').slice(0, spec.startsWith('@') ? 2 : 1).join('/')
  return NODE.has(name) || !goodName(name) ? null : name
}

// The packages a piece of code asks for, each once, in the order they come.
export function packages(code) {
  const clean = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;])\/\/.*$/gm, '$1')
  return [...new Set([...clean.matchAll(SPEC)].map(x => owner(x[2] ?? x[4] ?? x[6])).filter(Boolean))]
}

// A hidden comment can also start inside a list or a quote.
const COMMENT = /^(?:[\s>*+-]|\d{1,9}[.)])*<!--/

// The fenced pieces of an issue that can be JavaScript.
function fences(text) {
  const found = []
  let open = null, hidden = false
  for (const line of text.split(/\r?\n/)) {
    // GitHub does not show an HTML comment, so its code is not taken.
    if (!open && (hidden || COMMENT.test(line))) { hidden = !line.includes('-->'); continue }
    const mark = /^\s{0,3}(`{3,}|~{3,})\s*([^\s`]*)/.exec(line)
    if (!open && mark) open = { ticks: mark[1], lang: mark[2].toLowerCase(), lines: [] }
    else if (open && mark && mark[1][0] === open.ticks[0] && mark[1].length >= open.ticks.length && !mark[2]) { found.push(open); open = null }
    else if (open) open.lines.push(line)
  }
  if (open) found.push(open)
  return found.map(f => ({ lang: f.lang, code: f.lines.join('\n').trim() })).filter(f => f.code && CODE.has(f.lang))
}

// An issue, or null if a part of it could not stand in an address.
export const issueAt = (owner, repo, number) => /^[\w-]+$/.test(owner) && /^(?!\.+$)[\w.-]+$/.test(repo) && /^\d{1,10}$/.test(number) ? { owner, repo, number: Number(number) } : null

// The fenced code of an issue body. Its prose is never taken for code.
export const fenced = text => fences(text).map(f => ({ code: f.code, pkgs: packages(f.code) }))

// { issue } | { pkg } | { pieces: [{ code, pkgs }] } | { problem: 'empty' | 'tooBig' | 'noCode' }
export function readPaste(text) {
  const clean = text.replace(/^\uFEFF/, '').trim()
  if (!clean) return { problem: 'empty' }
  if (clean.length > LIMIT) return { problem: 'tooBig' }
  const address = ISSUE.exec(clean), issue = address && issueAt(address[1], address[2], address[3])
  if (issue) return { issue }
  const npm = NPM.exec(clean)
  if (npm && goodName(npm[1])) return { pkg: npm[1] }
  if (/^https?:\/\/\S+$/i.test(clean)) return { problem: 'address' }
  if (/^\s{0,3}(?:`{3,}|~{3,})/m.test(clean)) {
    const pieces = fenced(clean)
    return pieces.length ? { pieces } : { problem: 'noCode' }
  }
  return { pieces: [{ code: clean, pkgs: packages(clean) }] }
}

// Which piece to start with: the first that loads the package, else the longest.
export function best(pieces, pkg) {
  const at = pieces.findIndex(p => p.pkgs.includes(pkg) || (!pkg && p.pkgs.length))
  return at >= 0 ? at : pieces.reduce((top, p, i) => p.code.length > pieces[top].code.length ? i : top, 0)
}

// What somebody may type as a package: a name, a name with a version, an address on npm or a part of it.
export function packageName(text) {
  const clean = text.trim(), npm = NPM.exec(clean)
  const name = npm ? npm[1] : owner(clean.replace(/^(@?[^@]+)@.*$/, '$1')) ?? clean
  return goodName(name) ? name : clean
}
