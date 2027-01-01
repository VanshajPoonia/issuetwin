// One public issue from GitHub, and which package it is about. Nothing here touches the page.
import { goodName } from './imports.js'
import { parse } from './versions.js'
import { issueAt } from './paste.js'

const LIMIT = 1e6
const NOT_THERE = ['unknown', 'badName', 'noStable', 'tooBig']
const fail = (code, more) => Object.assign(Error(code), { code, ...more })
const within = signal => signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000)

async function read(response) {
  const reader = response.body.getReader(), decoder = new TextDecoder()
  let text = ''
  for (let size = 0; ;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    size += value.byteLength
    if (size > LIMIT) { reader.cancel(); throw fail('tooBig') }
    text += decoder.decode(value, { stream: true })
  }
}

// GitHub says in its own headers when the 60 reads of an hour come back.
function refused({ status, headers }) {
  const reset = Number(headers.get('x-ratelimit-reset'))
  return (status === 403 || status === 429) && headers.get('x-ratelimit-remaining') === '0' && reset ? fail('limit', { until: new Date(reset * 1000) }) : fail('busy')
}

const parsed = text => { try { return JSON.parse(text) } catch { return null } }

export async function readIssue({ owner, repo, number }, { signal } = {}) {
  if (!issueAt(owner, repo, number)) throw fail('gone')
  let text
  try {
    const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/issues/${number}`, {
      headers: { Accept: 'application/vnd.github.raw+json' }, credentials: 'omit', redirect: 'manual', signal: within(signal)
    })
    // A browser hides the status of a redirect, and a moved issue answers with one.
    if (response.type === 'opaqueredirect' || [301, 404, 410].includes(response.status)) throw fail('gone')
    if (!response.ok) throw refused(response)
    text = await read(response)
  } catch (e) {
    if (signal?.aborted || typeof e.code === 'string') throw e
    throw fail('network')
  }
  const found = parsed(text)
  if (typeof found?.title !== 'string') throw fail('busy')
  return { title: found.title, body: typeof found.body === 'string' ? found.body : '', created: found.created_at, open: found.state === 'open' }
}

// The name in the repo's own package.json, as jsDelivr holds it. Without one there is still the repo's name.
async function manifest(owner, repo, signal) {
  try {
    const response = await fetch(`https://cdn.jsdelivr.net/gh/${owner}/${repo}/package.json`, { signal: within(signal) })
    const name = response.ok ? parsed(await read(response))?.name : null
    return typeof name === 'string' ? name : null
  } catch (e) {
    if (signal?.aborted) throw e
    return null
  }
}

// An import names the package. A guess only counts if npm says the package lives in this repo.
export async function packageOf({ owner, repo }, pkgs, load, { signal } = {}) {
  if (pkgs.length) return pkgs.find(p => p === repo.toLowerCase()) ?? pkgs[0]
  const here = `${owner}/${repo}`.toLowerCase()
  const lives = async name => {
    try {
      const { repo: home } = await load(name, { signal })
      return Boolean(home) && `${home.owner}/${home.repo}`.toLowerCase() === here
    } catch (e) {
      if (NOT_THERE.includes(e.code)) return false
      throw e
    }
  }
  for (const name of new Set([await manifest(owner, repo, signal), repo.toLowerCase(), repo])) if (name && goodName(name) && await lives(name)) return name
  return null
}

// The major that was newest on that day. 'newest' when nothing was out yet.
export function lineOn(rows, date) {
  const day = String(date ?? '').slice(0, 10)
  const out = rows.filter(r => !r.gone && r.date && r.date.slice(0, 10) <= day)
  return out.length ? String(Math.max(...out.map(r => parse(r.v).nums[0]))) : 'newest'
}
