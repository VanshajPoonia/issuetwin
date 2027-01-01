// Release numbers and dates from npm. Everything else in the answer is dropped.
import { goodName } from './imports.js'
import { stable, parse, compare } from './versions.js'
import { home } from './file.js'

const LIMIT = 60e6
const fail = code => Object.assign(Error(code), { code })

async function read(response) {
  const reader = response.body.getReader(), decoder = new TextDecoder(), chunks = []
  for (let size = 0; ;) {
    const { done, value } = await reader.read()
    if (done) return chunks.join('') + decoder.decode()
    size += value.byteLength
    if (size > LIMIT) { reader.cancel(); throw fail('tooBig') }
    chunks.push(decoder.decode(value, { stream: true }))
  }
}

function trim(name, meta) {
  const versions = meta.versions ?? {}, time = meta.time ?? {}
  const rows = [...new Set([...Object.keys(versions), ...Object.keys(time)])].filter(v => parse(v)).sort(compare)
    .map(v => ({ v, date: time[v] ?? null, deprecated: Boolean(versions[v]?.deprecated), gone: !Object.hasOwn(versions, v) }))
  const finished = rows.filter(r => stable(r.v))
  if (!finished.some(r => !r.gone)) throw fail('noStable')
  return { name, repo: home(meta), latest: meta['dist-tags']?.latest ?? null, left: rows.filter(r => !stable(r.v)), rows: finished }
}

export async function load(name, { signal } = {}) {
  if (!goodName(name)) throw fail('badName')
  const limit = AbortSignal.timeout(20000)
  let meta
  try {
    const response = await fetch(`https://registry.npmjs.org/${name.replace('/', '%2F')}`, { signal: signal ? AbortSignal.any([signal, limit]) : limit })
    if (response.status === 404) throw fail('unknown')
    if (!response.ok) throw Object.assign(fail('busy'), { status: response.status })
    meta = JSON.parse(await read(response))
  } catch (e) {
    if (signal?.aborted || typeof e.code === 'string') throw e
    throw fail('network')
  }
  return trim(name, meta)
}

export function majors(rows) {
  const count = new Map()
  for (const { v } of rows) count.set(parse(v).nums[0], (count.get(parse(v).nums[0]) ?? 0) + 1)
  return [...count].sort((a, b) => a[0] - b[0]).map(([major, n]) => ({ major, count: n }))
}
