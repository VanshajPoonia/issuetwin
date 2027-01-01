// Version numbers and the ranges a package.json or lockfile can hold.
const STABLE = /^\d+\.\d+\.\d+$/
const VERSION = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/
const TOKEN = /^(\^|~>?|>=|<=|>|<|=)?v?(x|X|\*|\d+)(?:\.(x|X|\*|\d+))?(?:\.(x|X|\*|\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/

export const stable = v => STABLE.test(v)

export function parse(v) {
  const x = VERSION.exec(v)
  return x && { nums: [Number(x[1]), Number(x[2]), Number(x[3])], pre: x[4] ?? null }
}

const order = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]

function comparePre(a, b) {
  const x = a.split('.'), y = b.split('.')
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] === undefined) return -1
    if (y[i] === undefined) return 1
    const n = /^\d+$/.test(x[i]), m = /^\d+$/.test(y[i])
    if (n && m && Number(x[i]) !== Number(y[i])) return Number(x[i]) - Number(y[i])
    if (n !== m) return n ? -1 : 1
    if (!n && x[i] !== y[i]) return x[i] < y[i] ? -1 : 1
  }
  return 0
}

export function compare(a, b) {
  const x = parse(a), y = parse(b)
  const nums = order(x.nums, y.nums)
  if (nums) return nums
  if (x.pre === y.pre) return 0
  if (x.pre === null) return 1
  if (y.pre === null) return -1
  return comparePre(x.pre, y.pre)
}

// rows: npm's finished releases, oldest first. latest: the tag npm calls latest.
export function newest({ rows, latest }, have) {
  const top = rows.findLast(r => !r.gone).v, tagged = rows.some(r => r.v === latest && !r.gone) ? latest : top
  return parse(have) && compare(tagged, have) >= 0 ? tagged : top
}

const ANY = () => true
const NONE = () => false

// One comparator becomes a test on the three numbers of a stable version.
function test(token) {
  const x = TOKEN.exec(token)
  if (!x) return null
  let op = x[1] ?? '='
  const parts = [x[2], x[3], x[4]].map(p => p === undefined || /^[xX*]$/.test(p) ? null : Number(p))
  const known = parts[0] === null ? 0 : parts[1] === null ? 1 : parts[2] === null ? 2 : 3
  const low = parts.map((p, i) => i < known ? p : 0)
  // The first version above everything the written parts cover.
  const above = n => n === 1 ? [low[0] + 1, 0, 0] : [low[0], low[1] + 1, 0]
  const between = (from, to) => n => order(n, from) >= 0 && order(n, to) < 0
  if (known === 0) return op === '>' || op === '<' ? NONE : ANY
  if (x[5]) {
    if (op === '=') return NONE
    if (op === '>') op = '>='
    if (op === '<=') op = '<'
  }
  if (op === '=') return known === 3 ? n => order(n, low) === 0 : between(low, above(known))
  if (op === '^') {
    const at = low[0] > 0 || known === 1 ? 1 : low[1] > 0 || known === 2 ? 2 : 3
    return between(low, at === 1 ? [low[0] + 1, 0, 0] : at === 2 ? [0, low[1] + 1, 0] : [0, 0, low[2] + 1])
  }
  if (op[0] === '~') return between(low, above(Math.min(known, 2)))
  if (op === '>=') return n => order(n, low) >= 0
  if (op === '<') return n => order(n, low) < 0
  if (op === '>') return known === 3 ? n => order(n, low) > 0 : n => order(n, above(known)) >= 0
  return known === 3 ? n => order(n, low) <= 0 : n => order(n, above(known)) < 0
}

function part(text) {
  const hyphen = /^(\S+)\s+-\s+(\S+)$/.exec(text)
  const tokens = hyphen ? [`>=${hyphen[1]}`, `<=${hyphen[2]}`] : text.replace(/(\^|~>?|>=|<=|>|<|=)\s+/g, '$1').split(/\s+/).filter(Boolean)
  const tests = tokens.map(test)
  return tests.includes(null) ? null : n => tests.every(t => t(n))
}

// null means we cannot read the range, such as a git address or a tag.
export function inRange(v, range) {
  const parts = String(range).split('||').map(p => part(p.trim()))
  if (parts.includes(null)) return null
  return stable(v) && parts.some(p => p(parse(v).nums))
}
