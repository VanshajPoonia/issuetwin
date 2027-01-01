// The Action with a fake event file, a fake GitHub on 127.0.0.1 and a stand in for Chrome.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fakeChrome, scratch } from './fake-chrome.mjs'

const ACTION = fileURLToPath(new URL('../bin/action.mjs', import.meta.url))
const BOT = { login: 'github-actions[bot]' }
const DONE = {
  end: 'done', exit: 1, package: 'jar', releases: { from: '1.0.0', to: '1.0.1', count: 2 }, headline: 'Born in 1.0.1. Still alive.', lines: [], bug: null,
  answers: [{ from: '1.0.0', to: '1.0.0', count: 1, bug: false, output: 'true' }, { from: '1.0.1', to: '1.0.1', count: 1, bug: true, output: 'false' }],
  couldNotRun: [], next: null, link: 'https://issuetwin.pages.dev/#see=life&code=m'
}
const ISSUE = "It broke, see below.\n\n```js\nimport jar from 'jar'\njar.ok()\n```\n"

// comments is what the fake GitHub holds. Every request is written down.
async function github(comments = [], status = 200) {
  const asked = []
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', d => body += d).on('end', () => {
      asked.push({ method: req.method, url: req.url, token: req.headers.authorization, body: body && JSON.parse(body).body })
      const page = Number(new URL(req.url, 'http://x').searchParams.get('page') ?? 1)
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(req.method === 'GET' ? comments.slice((page - 1) * 100, page * 100) : {}))
    })
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  return { asked, server, url: `http://127.0.0.1:${server.address().port}` }
}

async function action({ body = ISSUE, reply = DONE, comments, status, env = {} } = {}) {
  const dir = scratch(), event = join(dir, 'event.json')
  writeFileSync(event, JSON.stringify({ action: 'labeled', issue: { number: 7, title: 'x', body } }))
  const fake = fakeChrome({ reply }), hub = await github(comments, status)
  const child = spawn(process.execPath, [ACTION], { env: {
    PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: dir, CHROME_PATH: fake.path, GITHUB_EVENT_PATH: event,
    GITHUB_REPOSITORY: 'jar-org/jar', GITHUB_API_URL: hub.url, GITHUB_TOKEN: 'secret-token', ISSUETWIN_PACKAGE: 'jar', ...env
  } })
  let log = ''
  child.stdout.on('data', d => log += d)
  child.stderr.on('data', d => log += d)
  const exit = await new Promise(done => child.on('close', done))
  hub.server.close()
  const chrome = existsSync(fake.log) ? JSON.parse(readFileSync(fake.log, 'utf8')) : null
  return { exit, log, chrome, asked: hub.asked, written: hub.asked.filter(a => a.method !== 'GET') }
}

// The text outside fenced blocks and the number of blocks, as CommonMark reads fences.
function outside(markdown) {
  const rest = []
  let open = null, blocks = 0
  for (const line of markdown.split(/\r\n|\r|\n/)) {
    const ticks = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (!open && ticks) { open = ticks; blocks++ }
    else if (open && ticks && ticks[0] === open[0] && ticks.length >= open.length && !line.trim().slice(ticks.length).trim()) open = null
    else if (!open) rest.push(line)
  }
  return { text: rest.join('\n'), blocks, closed: !open }
}

test('one new comment with the answers and the code of the issue', async () => {
  const { exit, log, chrome, asked, written } = await action()
  assert.deepEqual([exit, log], [0, 'Commented on issue 7.\n'])
  assert.deepEqual(written.map(w => [w.method, w.url]), [['POST', '/repos/jar-org/jar/issues/7/comments']])
  assert.ok(asked.every(a => a.token === 'Bearer secret-token'))
  assert.equal(written[0].body, [
    '<!-- issuetwin:jar -->', 'IssueTwin ran the code from this issue on releases of `jar`.',
    '```text\nBorn in 1.0.1. Still alive.\n1.0.0, 1 release: true\n1.0.1, 1 release: false (the bug)\n```',
    'The code it ran:', "```js\nimport jar from 'jar'\njar.ok()\n```", '[Run it yourself](https://issuetwin.pages.dev/#see=life&code=m)'
  ].join('\n\n'))
  assert.match(chrome.asked, /"code":"import jar from 'jar'\\njar\.ok\(\)","releases":"newest"/)
  assert.ok(!Object.values(chrome.env).includes('secret-token') && !('GITHUB_TOKEN' in chrome.env) && !('GITHUB_EVENT_PATH' in chrome.env))
  assert.ok(!chrome.argv.some(a => /no-sandbox/.test(a)))
})

test('the next run edits its own comment and nobody else can take its place', async () => {
  const filler = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, user: BOT, body: 'another workflow' }))
  const comments = [
    ...filler.slice(0, 99),
    { id: 500, user: { login: 'mallory' }, body: '<!-- issuetwin:jar -->\nmine' },
    { id: 501, user: BOT, body: 'Quoted: <!-- issuetwin:jar -->' },
    { id: 502, user: BOT, body: '<!-- issuetwin:lid -->\nanother package' },
    { id: 503, user: BOT, body: '<!-- issuetwin:jar -->\nthe old answer' }
  ]
  const { exit, written } = await action({ comments })
  assert.deepEqual([exit, written.map(w => [w.method, w.url])], [0, [['PATCH', '/repos/jar-org/jar/issues/comments/503']]])
})

test('text from the issue and from a release stays inside the code blocks', async () => {
  const code = "import x from 'jar'\nx('````')\n// @octocat\n```js ::set-output"
  const reply = {
    ...DONE, headline: 'This code also needs @octocat/team. [x](http://evil.test) #1', lines: ['``` @everyone'],
    answers: [{ ...DONE.answers[0], output: 'a\r```\r@octocat ~~~ <!-- x --> ``````````' }, { ...DONE.answers[1], output: '::add-mask::@octocat' }]
  }
  const { exit, log, written } = await action({ body: `\`\`\`\`\`js\n${code}\n\`\`\`\`\``, reply })
  const told = outside(written[0].body)
  assert.deepEqual([exit, told.blocks, told.closed], [0, 2, true])
  assert.doesNotMatch(told.text, /@|evil|#1|set-output|add-mask/)
  assert.equal(log, 'Commented on issue 7.\n')
})

test('a very long result stays a comment GitHub takes', async () => {
  const reply = { ...DONE, answers: Array.from({ length: 3000 }, () => ({ ...DONE.answers[0], output: 'y'.repeat(500) })) }
  const { written } = await action({ body: `\`\`\`js\n${'x'.repeat(60000)}\n\`\`\``, reply })
  assert.ok(written[0].body.length < 20000)
  assert.match(written[0].body, /and 2960 more/)
})

test('a cut through an emoji is still good text, and random code was run', async () => {
  const { written } = await action({ body: `\`\`\`js\n${'x'.repeat(2999)}\u{1f41e}\n\`\`\``, reply: { ...DONE, end: 'unsure', headline: 'This code gives a different answer each time.', answers: [], link: null } })
  assert.ok(written[0].body.isWellFormed())
  assert.match(written[0].body, /IssueTwin ran the code/)
})

test('an issue without fenced code gets told so and starts no browser', async () => {
  const { exit, chrome, written } = await action({ body: 'jar.ok() is broken @octocat' })
  assert.deepEqual([exit, chrome], [0, null])
  assert.match(written[0].body, /could not run this issue with `jar`\.\n\n```text\nWe found no code/)
  assert.doesNotMatch(written[0].body, /octocat|The code it ran/)
})

test('a run that did not end writes nothing over an older answer', async () => {
  for (const got of [
    await action({ reply: { ...DONE, end: 'paused', headline: '@octocat' } }),
    await action({ env: { CHROME_PATH: '/nowhere/chrome' } })
  ]) {
    assert.deepEqual([got.exit, got.asked], [3, []])
    assert.match(got.log, /^There is no answer to post, so no comment was written\. \((paused|chrome)\)\n$/)
  }
})

test('a wrong setting is 2 and a GitHub that refuses is 3', async () => {
  for (const env of [{ ISSUETWIN_PACKAGE: '' }, { ISSUETWIN_PACKAGE: 'a -->' }, { ISSUETWIN_RELEASES: '4.x' }]) {
    const got = await action({ env })
    assert.deepEqual([got.exit, got.asked, got.chrome], [2, [], null])
  }
  for (const [status, log] of [[403, 'GitHub answered 403. The workflow needs: permissions: issues: write\n'], [500, 'GitHub answered 500.\n']]) {
    const got = await action({ status })
    assert.deepEqual([got.exit, got.log], [3, log])
  }
})

test('the action file passes no issue text through an expression', () => {
  const yml = readFileSync(new URL('../action.yml', import.meta.url), 'utf8')
  assert.deepEqual([...yml.matchAll(/\$\{\{\s*([^}]*?)\s*\}\}/g)].map(m => m[1]), ['inputs.package', 'inputs.releases', 'github.token'])
  assert.doesNotMatch(yml.split('\n').filter(l => /^\s*-?\s*run:/.test(l)).join(), /\$\{\{/)
})
