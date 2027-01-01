// Reads which packages a project has, from the text of its package.json or lockfile.
import { parse, inRange } from './versions.js'
import { goodName } from './imports.js'

const LIMIT = 10e6
const SECTIONS = ['dependencies', 'devDependencies', 'optionalDependencies']
const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x)

// Names can be __proto__, so they are only ever Map keys and values.
function collector() {
  const found = new Map()
  let skipped = 0
  return {
    version(name, version) {
      if (typeof version === 'string' && parse(version)) found.set(`${name}\0${version}`, { name, version })
      else skipped++
    },
    range(name, range) { found.set(`${name}\0~${range}`, { name, range }) },
    skip() { skipped++ },
    done: kind => ({ kind, found: [...found.values()], skipped })
  }
}

function walk(list, deps) {
  for (const [name, entry] of Object.entries(deps ?? {})) {
    const alias = /^npm:(.+)@([^@]+)$/.exec(entry?.version)
    if (alias) list.version(alias[1], alias[2])
    else list.version(name, entry?.version)
    walk(list, entry?.dependencies)
  }
}

function json(data) {
  const list = collector()
  if (data.lockfileVersion !== undefined) {
    if (!isObject(data.packages)) walk(list, data.dependencies)
    else for (const [key, entry] of Object.entries(data.packages)) {
      const at = key.lastIndexOf('node_modules/')
      if (at >= 0 && !entry?.link) list.version(entry?.name ?? key.slice(at + 13), entry?.version)
    }
    return list.done('package-lock.json')
  }
  if (typeof data.name !== 'string' && !SECTIONS.some(s => isObject(data[s]))) return { problem: 'unknown' }
  for (const section of SECTIONS) {
    for (const [name, spec] of Object.entries(data[section] ?? {})) {
      const alias = /^npm:(@?[^@]+)(?:@(.*))?$/.exec(spec)
      if (typeof spec !== 'string') list.skip()
      else if (alias) list.range(alias[1], alias[2] ?? '*')
      else list.range(name, spec)
    }
  }
  return list.done('package.json')
}

// The real package name behind the first spec of a yarn header. null for the project's own packages.
function yarnName(header) {
  const spec = header.slice(0, -1).replaceAll('"', '').split(',')[0].trim()
  if (spec.includes('@workspace:')) return null
  const alias = spec.indexOf('@npm:')
  if (alias > 0) {
    const rest = spec.slice(alias + 5), at = rest.lastIndexOf('@')
    return at > 0 ? rest.slice(0, at) : spec.slice(0, alias)
  }
  return spec.slice(0, spec.indexOf('@', 1))
}

function yarn(lines) {
  const list = collector()
  let name = null
  for (const line of lines) {
    // A very long key sits after a question mark, with its colon on the next line.
    const header = line.startsWith('? ') ? `${line.slice(2)}:` : line
    if (header !== ':' && /^[^\s#].*:$/.test(header)) {
      if (name !== null) return { problem: 'broken' }
      name = header.startsWith('__metadata') ? null : yarnName(header)
    } else if (name !== null) {
      const found = /^ {2}version(?: "([^"]+)"|: "?([^"\s]+)"?)$/.exec(line)
      if (!found) continue
      const version = found[1] ?? found[2]
      // A workspace of the project itself, not a package from npm.
      if (version !== '0.0.0-use.local') list.version(name, version)
      name = null
    }
  }
  return name === null ? list.done('yarn.lock') : { problem: 'broken' }
}

function pnpm(lines) {
  const list = collector()
  let section = ''
  for (const line of lines) {
    if (/^\S/.test(line)) section = line.replace(/:.*$/, '')
    else if ((section === 'packages' || section === 'snapshots') && /^ {2}(\? .+|[^\s?:].*:( \{\})?)$/.test(line)) {
      const raw = line.trim(), long = raw.startsWith('? ')
      const key = (long ? raw.slice(2) : raw.replace(/:( \{\})?$/, '')).replace(/['"]/g, '').split('(')[0].replace(/^\//, '')
      const found = /^((?:@[^/@]+\/)?[^/@]+)[@/](\d+\.\d+\.\d+[^_]*)(?:_.*)?$/.exec(key)
      if (found) list.version(found[1], found[2])
      else list.skip()
    }
  }
  return list.done('pnpm-lock.yaml')
}

export function read(text) {
  if (text.length > LIMIT || new Blob([text]).size > LIMIT) return { problem: 'tooBig' }
  const clean = text.replace(/^\uFEFF/, '').trim()
  if (!clean) return { problem: 'empty' }
  if (clean.startsWith('{')) {
    let data
    try {
      data = JSON.parse(clean)
    } catch {
      // bun.lock is JSON with extra commas. It is not cut off.
      return { problem: /^\{\s*"lockfileVersion":\s*\d+,\s*("configVersion":\s*\d+,\s*)?"workspaces":/.test(clean) ? 'unknown' : 'broken' }
    }
    return json(data)
  }
  const lines = clean.split(/\r?\n/)
  if (/^# yarn lockfile v1\s*$/m.test(clean) || /^__metadata:/m.test(clean)) return yarn(lines)
  if (/^lockfileVersion:/m.test(clean)) return pnpm(lines)
  return { problem: 'unknown' }
}

// A spec that points somewhere else than npm. No range holds a slash, so one means an address or a folder.
const ELSEWHERE = /\/|^(?:workspace|file|link|portal|patch|git|github|gitlab|bitbucket|gist|https?|ssh):/
const NUMBER = /(?:^|[@/])v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/

// What a lockfile wrote for one dependency: a version, or an address or folder of its own.
function installed(value) {
  const plain = String(value).replace(/["']/g, '').replace(/\(.*$/, '').replace(/_.*$/, '')
  // yarn gives your own workspaces a version of their own.
  const found = /^(?:link|file|workspace|git|https?|ssh|github)[:+]|:\/\/|^github\.com\/|-use\.local$/.test(plain) ? null : NUMBER.exec(plain)
  return found ? { version: found[1] } : { local: true }
}

// Every dependency a package.json names, each once.
function declared(manifest) {
  const list = new Map()
  for (const section of SECTIONS) {
    for (const [as, spec] of Object.entries(manifest[section] ?? {})) {
      if (list.has(as) || typeof spec !== 'string') continue
      const alias = /^npm:(@?[^@]+)(?:@(.*))?$/.exec(spec)
      // yarn also writes npm:4.17.21, a range and no other name.
      if (spec.startsWith('npm:') && inRange('0.0.0', spec.slice(4)) !== null) list.set(as, { as, name: as, range: spec.slice(4) })
      else list.set(as, alias ? { as, name: alias[1], range: alias[2] ?? '*' } : { as, name: as, range: spec })
    }
  }
  return [...list.values()]
}

// package-lock 2 and 3 keep what was installed for each name.
function fromPackages(packages) {
  return ({ as }) => {
    const entry = Object.hasOwn(packages, `node_modules/${as}`) ? packages[`node_modules/${as}`] : null
    if (!entry) return null
    return entry.link || /^(?:git|file:|link:|github:)/.test(entry.resolved ?? '') ? { local: true } : installed(entry.version)
  }
}

// yarn writes the version under every range that was asked for, yours too.
function fromYarn(lines) {
  const specs = new Map()
  let asked = null
  for (const line of lines) {
    const header = line.startsWith('? ') ? `${line.slice(2)}:` : line
    if (header !== ':' && /^[^\s#].*:$/.test(header)) asked = header.slice(0, -1).replaceAll('"', '').split(',').map(spec => spec.trim())
    else if (asked) {
      const found = /^ {2}version(?: "([^"]+)"|: "?([^"\s]+)"?)$/.exec(line)
      if (!found) continue
      for (const spec of asked) specs.set(spec, found[1] ?? found[2])
      asked = null
    }
  }
  return ({ as, name, range }) => {
    const spec = name === as ? range : `npm:${name}@${range}`
    const version = specs.get(`${as}@${spec}`) ?? specs.get(`${as}@npm:${spec}`)
    return version ? installed(version) : null
  }
}

// pnpm lists what the project itself has, under importers "." or at the top in older files.
function fromPnpm(lines) {
  const versions = new Map(), path = []
  for (const line of lines) {
    const found = /^( *)(?:'([^']+)'|"([^"]+)"|([^\s:'"#?-][^:]*)):(?: +(.*))?$/.exec(line)
    if (!found) continue
    const [, space, single, double, bare, value] = found
    while (path.length && path.at(-1).depth >= space.length) path.pop()
    path.push({ depth: space.length, key: single ?? double ?? bare })
    const keys = path.map(p => p.key), [section, name, field] = keys[0] === 'importers' ? keys[1] === '.' ? keys.slice(2) : [] : keys
    if (value && SECTIONS.includes(section) && name && (field === undefined || field === 'version')) versions.set(name, value)
  }
  return ({ as }) => versions.has(as) ? installed(versions.get(as)) : null
}

// The packages that are yours, with the version the lockfile has for each. '' means the file does not say.
export function direct(text, manifest = '') {
  const file = read(text)
  if (file.problem) return file
  const clean = text.replace(/^\uFEFF/, '').trim(), lines = clean.split(/\r?\n/)
  let list, lookup = () => null
  if (file.kind === 'package.json') list = declared(JSON.parse(clean))
  else {
    const data = file.kind === 'package-lock.json' ? JSON.parse(clean) : null
    if (isObject(data?.packages?.[''])) {
      list = declared(data.packages[''])
      lookup = fromPackages(data.packages)
    } else {
      if (!manifest.trim()) return { problem: 'manifest' }
      const yours = read(manifest)
      if (yours.problem === 'broken' || yours.problem === 'tooBig') return { problem: yours.problem }
      if (yours.kind !== 'package.json') return { problem: 'notManifest' }
      list = declared(JSON.parse(manifest.replace(/^\uFEFF/, '').trim()))
      lookup = data ? ({ as }) => data.dependencies && Object.hasOwn(data.dependencies, as) ? installed(data.dependencies[as]?.version) : null
        : file.kind === 'yarn.lock' ? fromYarn(lines) : fromPnpm(lines)
    }
  }
  return {
    deps: list.map(dep => {
      const found = lookup(dep), local = ELSEWHERE.test(dep.range) || Boolean(found?.local), pinned = dep.range.replace(/^=/, '')
      // Not found under its name: the one version in the lockfile that fits, or the pinned one.
      const fits = file.kind === 'package.json' ? [] : file.found.filter(f => f.name === dep.name && f.version && inRange(f.version, dep.range) === true)
      const version = local ? '' : found?.version ?? (fits.length === 1 ? fits[0].version : parse(pinned) ? pinned.replace(/^v/, '') : '')
      // A lockfile without the name means it may be a package of your own, so it is not sent.
      const known = file.kind === 'package.json' || Boolean(found) || fits.length > 0
      return { ...dep, version, ask: !local && known && goodName(dep.name) && (version !== '' || inRange('0.0.0', dep.range) !== null) }
    })
  }
}
