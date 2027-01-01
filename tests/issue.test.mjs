import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readIssue, packageOf, lineOn } from '../js/issue.js'

const real = globalThis.fetch
afterEach(() => { globalThis.fetch = real })

// Every request is kept, so a test can count them.
function fake(answer) {
  const asked = []
  globalThis.fetch = async (url, options) => {
    asked.push({ url, options })
    const got = await answer(url)
    if (got instanceof Error) throw got
    return got
  }
  return asked
}
const at = { owner: 'colinhacks', repo: 'zod', number: 91 }
const reply = (body, status = 200, headers = {}) => new Response(body, { status, headers })
const ISSUE = JSON.stringify({ title: 'It broke', body: 'text', created_at: '2020-07-17T10:00:00Z', state: 'open' })
const code = (want, more) => e => { assert.equal(e.code, want, e.message); more?.(e); return true }

test('one GET with the raw header, no key and no cookie', async () => {
  const asked = fake(() => reply(ISSUE))
  assert.deepEqual(await readIssue(at), { title: 'It broke', body: 'text', created: '2020-07-17T10:00:00Z', open: true })
  assert.equal(asked.length, 1)
  const [{ url, options }] = asked
  assert.equal(url, 'https://api.github.com/repos/colinhacks/zod/issues/91')
  assert.deepEqual([options.headers, options.credentials, options.redirect, options.method ?? 'GET'], [{ Accept: 'application/vnd.github.raw+json' }, 'omit', 'manual', 'GET'])
})

test('a pull request and an issue without a body are read like any issue', async () => {
  fake(() => reply(JSON.stringify({ title: 'Fix', body: null, created_at: '2020-01-01T00:00:00Z', state: 'closed', pull_request: {} })))
  assert.deepEqual(await readIssue(at), { title: 'Fix', body: '', created: '2020-01-01T00:00:00Z', open: false })
})

test('moved, gone or private is one error', async () => {
  for (const status of [301, 404, 410]) {
    fake(() => reply('{}', status))
    await assert.rejects(readIssue(at), code('gone'), String(status))
  }
  // A browser hides the status of a redirect it was told not to follow.
  fake(() => ({ type: 'opaqueredirect', status: 0, ok: false, headers: new Headers() }))
  await assert.rejects(readIssue(at), code('gone'))
})

test('the limit says when it ends, from the header of GitHub', async () => {
  for (const status of [403, 429]) {
    fake(() => reply('{}', status, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1800000000' }))
    await assert.rejects(readIssue(at), code('limit', e => assert.deepEqual(e.until, new Date(1800000000 * 1000))), String(status))
  }
})

test('any other refusal, a broken answer and an empty one are busy', async () => {
  for (const [body, status, headers] of [
    ['{}', 403, { 'x-ratelimit-remaining': '12', 'x-ratelimit-reset': '1800000000' }], ['{}', 403, {}], ['{}', 429, { 'x-ratelimit-remaining': '0' }],
    ['{}', 500, {}], ['', 200, {}], ['<html>', 200, {}], ['null', 200, {}], ['{"message":"no"}', 200, {}]
  ]) {
    fake(() => reply(body, status, headers))
    await assert.rejects(readIssue(at), code('busy'), `${status} ${body}`)
  }
})

test('a dead line is network and an answer over 1 MB is not read', async () => {
  fake(() => TypeError('Failed to fetch'))
  await assert.rejects(readIssue(at), code('network'))
  fake(() => new DOMException('late', 'TimeoutError'))
  await assert.rejects(readIssue(at), code('network'))
  fake(() => reply('x'.repeat(1e6 + 1)))
  await assert.rejects(readIssue(at), code('tooBig'))
})

test('a stop is a stop and not an error of the line', async () => {
  const stop = new AbortController()
  fake(() => { stop.abort(); return new DOMException('stopped', 'AbortError') })
  await assert.rejects(readIssue(at, { signal: stop.signal }), { name: 'AbortError' })
})

test('a name that could leave the address is never asked for', async () => {
  const asked = fake(() => reply(ISSUE))
  for (const bad of [{ owner: '..' }, { owner: 'a/b' }, { repo: '..' }, { repo: 'a?b' }, { repo: 'a%2Fb' }, { number: '1e30' }, { number: '9'.repeat(11) }]) {
    await assert.rejects(readIssue({ ...at, ...bad }), code('gone'), JSON.stringify(bad))
  }
  assert.equal(asked.length, 0)
})

const npm = known => {
  const asked = []
  const load = async name => {
    asked.push(name)
    if (known[name] instanceof Error) throw known[name]
    if (!Object.hasOwn(known, name)) throw Object.assign(Error('unknown'), { code: 'unknown' })
    return { name, repo: known[name] }
  }
  return { load, asked }
}
const ZOD = { owner: 'colinhacks', repo: 'zod' }

test('an import names the package and nothing is asked', async () => {
  const asked = fake(() => reply('{}')), { load, asked: names } = npm({})
  assert.equal(await packageOf(at, ['express', 'zod'], load), 'zod', 'the one named like the repo')
  assert.equal(await packageOf(at, ['express', 'yup'], load), 'express')
  assert.deepEqual([asked.length, names], [0, []])
})

test('the package.json of the repo counts only if npm says it lives there', async () => {
  const mono = { owner: 'jar-org', repo: 'mono' }
  const asked = fake(() => reply('{"name":"jar"}'))
  assert.equal(await packageOf(mono, [], npm({ jar: { owner: 'Jar-Org', repo: 'MONO' } }).load), 'jar')
  assert.equal(asked[0].url, 'https://cdn.jsdelivr.net/gh/jar-org/mono/package.json')
  assert.equal(await packageOf(mono, [], npm({ jar: { owner: 'somebody', repo: 'else' } }).load), null)
  assert.equal(await packageOf(mono, [], npm({ jar: null }).load), null)
})

test('then the name of the repo itself, small letters first', async () => {
  fake(() => reply('', 404))
  const { load, asked } = npm({ 'chart.js': { owner: 'chartjs', repo: 'Chart.js' } })
  assert.equal(await packageOf({ owner: 'chartjs', repo: 'Chart.js' }, [], load), 'chart.js')
  assert.deepEqual(asked, ['chart.js'])
  for (const answer of [() => TypeError('offline'), () => reply('not json'), () => reply('{"name":7}'), () => reply('{"name":"../x"}')]) {
    fake(answer)
    assert.equal(await packageOf(ZOD, [], npm({ zod: ZOD }).load), 'zod')
  }
})

test('npm being down is said and not taken for no package', async () => {
  fake(() => reply('{"name":"zod"}'))
  await assert.rejects(packageOf(ZOD, [], npm({ zod: Object.assign(Error('network'), { code: 'network' }) }).load), code('network'))
})

const released = list => list.map(([v, date, gone = false]) => ({ v, date: date && `${date}T12:00:00.000Z`, gone }))

// zod as it was: 3.0 came after issue 91 was written.
const RELEASES = released([['1.0.0', '2020-03-07'], ['1.9.1', '2020-07-17'], ['1.11.17', '2020-12-06'], ['3.0.0', '2021-05-16'], ['3.22.4', '2023-10-04']])

test('zod 91 from 17 July 2020 starts on 1.x', () => {
  assert.equal(lineOn(RELEASES, '2020-07-17T08:00:00Z'), '1')
})

test('the newest line of that day counts, also when an older one got a later fix', () => {
  const rows = released([['1.0.0', '2020-01-01'], ['2.0.0', '2020-02-01'], ['1.0.1', '2020-03-01']])
  assert.equal(lineOn(rows, '2020-04-01T00:00:00Z'), '2')
  assert.equal(lineOn(rows, '2020-02-01T00:00:00Z'), '2', 'the same day counts')
})

test('a day before the first release or no day at all is the newest line', () => {
  assert.equal(lineOn(RELEASES, '2019-01-01T00:00:00Z'), 'newest')
  assert.equal(lineOn(RELEASES, undefined), 'newest')
  assert.equal(lineOn(released([['4.0.0', '2030-01-01', false], ['1.0.0', null], ['2.0.0', '2019-01-01', true]]), '2020-01-01T00:00:00Z'), 'newest')
})
