// Reads which packages a project has, from the text of its package.json or lockfile.
import { parse } from './versions.js'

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
    if (/^[^\s#].*:$/.test(line)) {
      if (name !== null) return { problem: 'broken' }
      name = line.startsWith('__metadata') ? null : yarnName(line)
    } else if (name !== null) {
      const found = /^ {2}version(?: "([^"]+)"|: "?([^"\s]+)"?)$/.exec(line)
      if (!found) continue
      list.version(name, found[1] ?? found[2])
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
    else if ((section === 'packages' || section === 'snapshots') && /^ {2}\S.*:( \{\})?$/.test(line)) {
      const key = line.trim().replace(/:( \{\})?$/, '').replaceAll("'", '').split('(')[0].replace(/^\//, '')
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
      return { problem: 'broken' }
    }
    return json(data)
  }
  const lines = clean.split(/\r?\n/)
  if (/^# yarn lockfile v1\s*$/m.test(clean) || /^__metadata:/m.test(clean)) return yarn(lines)
  if (/^lockfileVersion:/m.test(clean)) return pnpm(lines)
  return { problem: 'unknown' }
}
