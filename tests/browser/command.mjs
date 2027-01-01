// The command with the real Chrome and the real npm, and its page side with a fake npm where the line has to be lost.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtempSync, readdirSync, readlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fake, meta, open } from './fake.mjs'

const COMMAND = fileURLToPath(new URL('../../bin/issuetwin.mjs', import.meta.url))
const ACTION = fileURLToPath(new URL('../../bin/action.mjs', import.meta.url))
const PICK = "JSON.stringify(m.pick({ 'a.b': 1, a: { b: 2 } }, 'a.b'))"

// Its own temp folder, so the Chrome profile of this one run can be seen.
function start(args, code, options = {}) {
  const temp = mkdtempSync(join(tmpdir(), 'command-'))
  const child = spawn(process.execPath, [COMMAND, ...args], { env: { ...process.env, TMPDIR: temp }, ...options })
  let out = '', err = ''
  child.stdout.on('data', d => out += d)
  child.stderr.on('data', d => err += d)
  child.stdin.end(code)
  const done = new Promise(resolve => child.on('close', exit => resolve({ exit, out, err })))
  const profiles = () => readdirSync(temp).filter(n => n.startsWith('issuetwin-'))
  return { child, done, temp, profiles }
}
const wait = ms => new Promise(done => setTimeout(done, ms))
const alive = pid => { try { return process.kill(pid, 0) } catch { return false } }

// Chrome leaves its own process id in the profile it holds.
async function chromeOf(run) {
  for (let i = 0; i < 200; i++) {
    try { return Number(readlinkSync(join(run.temp, run.profiles()[0], 'SingletonLock')).split('-').at(-1)) } catch { await wait(50) }
  }
  throw Error('no Chrome')
}
const gone = async (run, pid) => {
  await wait(1500)
  assert.deepEqual([run.profiles(), alive(pid)], [[], false])
}
// Every release takes its full 2 seconds, so there is a middle to stop in.
const SLOW = 'for (;;) {}'

export default async function ({ browser, check }) {
  await check('lodash as in the plan: the answer changed, exit 1', async () => {
    const { exit, out } = await start(['lodash', '-', '--json'], PICK).done
    const got = JSON.parse(out)
    assert.deepEqual([exit, got.end, got.answers.map(a => a.from)], [1, 'done', ['4.0.0', '4.17.0', '4.17.2']])
    return `${got.headline} ${got.releases.count} releases`
  })

  await check('a bug that is gone, exit 0, and from a release on', async () => {
    const run = start(['lodash', '-', '--from', '4.17.0'], `${PICK.slice(15, -1)}['a.b'] === 1`)
    const { exit, out } = await run.done
    assert.equal(exit, 0)
    assert.match(out, /Gone in 4\.17\.2\./)
    assert.deepEqual(run.profiles(), [])
    return out.split('\n')[0]
  })

  await check('wrong input is 2: a package npm does not know and a major it does not have', async () => {
    const unknown = await start(['issuetwin-no-such-package-here', '-'], 'm').done
    const major = await start(['lodash', '-', '--releases', '9'], 'm').done
    assert.deepEqual([unknown.exit, major.exit, major.err], [2, 2, 'npm has no 9.x of this package.\n'])
    return unknown.err.trim()
  })

  await check('four at once give the same answer', async () => {
    const runs = [1, 2, 3, 4].map(() => start(['ms', '-'], "m('1h')"))
    const all = await Promise.all(runs.map(r => r.done))
    assert.deepEqual(all.map(r => r.exit), [0, 0, 0, 0])
    assert.equal(new Set(all.map(r => r.out.split('\n')[0])).size, 1)
    assert.deepEqual(runs.flatMap(r => r.profiles()), [])
  })

  await check('the code reaches no server on this computer', async () => {
    let hits = 0
    const server = createServer((req, res) => { hits++; res.writeHead(200, { 'access-control-allow-origin': '*', 'content-type': 'text/javascript' }).end('export default 1') })
    await new Promise(done => server.listen(0, '127.0.0.1', done))
    const at = `http://127.0.0.1:${server.address().port}/`
    // The word import is split, else we refuse the code before it runs.
    const code = `const tries = [() => fetch('${at}a'), () => (0, eval)('imp' + 'ort("${at}b.js")')];\nconst got = await Promise.all(tries.map(t => Promise.resolve().then(t).then(() => 'read', () => 'nothing')))\ngot.join()`
    const { out } = await start(['ms', '-', '--json'], code).done
    server.close()
    assert.deepEqual([JSON.parse(out).answers.map(a => a.output), hits], [["'nothing,nothing'"], 0])
  })

  await check('Ctrl C in the middle ends Chrome and removes its folder', async () => {
    // A terminal sends it to the whole group, Chrome included.
    const run = start(['lodash', '-', '--json'], SLOW, { detached: true }), pid = await chromeOf(run)
    await wait(2500)
    const pressed = Date.now()
    process.kill(-run.child.pid, 'SIGINT')
    const { exit, out } = await run.done
    assert.deepEqual([exit, JSON.parse(out).end], [3, 'stopped'])
    await gone(run, pid)
    return `ended ${Date.now() - pressed - 1500} ms after the press`
  })

  await check('a Chrome killed from outside ends with 3', async () => {
    const run = start(['lodash', '-'], SLOW), pid = await chromeOf(run)
    await wait(2500)
    process.kill(pid, 'SIGKILL')
    const { exit, err } = await run.done
    assert.deepEqual([exit, err], [3, 'Chrome closed before the run was over.\n'])
    await gone(run, pid)
  })

  await check('the Action on a fake GitHub: one comment from the real run', async () => {
    const event = join(mkdtempSync(join(tmpdir(), 'action-')), 'event.json'), written = []
    writeFileSync(event, JSON.stringify({ issue: { number: 7, body: `pick is wrong\n\n\`\`\`js\n${PICK}\n\`\`\`\n` } }))
    const hub = createServer((req, res) => {
      let body = ''
      req.on('data', d => body += d).on('end', () => {
        if (req.method !== 'GET') written.push(JSON.parse(body).body)
        res.writeHead(200, { 'content-type': 'application/json' }).end('[]')
      })
    })
    await new Promise(done => hub.listen(0, '127.0.0.1', done))
    const child = spawn(process.execPath, [ACTION], { env: { ...process.env, GITHUB_EVENT_PATH: event, GITHUB_REPOSITORY: 'jar-org/jar', GITHUB_API_URL: `http://127.0.0.1:${hub.address().port}`, GITHUB_TOKEN: 'none', ISSUETWIN_PACKAGE: 'lodash' } })
    const exit = await new Promise(done => child.on('close', done))
    hub.close()
    assert.deepEqual([exit, written.length], [0, 1])
    assert.match(written[0], /^<!-- issuetwin:lodash -->[\s\S]*4\.17\.0 to 4\.17\.1, 2 releases/)
    return written[0].split('\n')[5]
  })

  // job() of js/job.js inside a page, where npm and jsDelivr can be faked.
  async function inPage(input, release, packages = { jar: meta(Array.from({ length: 56 }, (_, i) => `1.0.${i}`)) }) {
    const context = await browser.newContext()
    await fake(context, { packages, release })
    const { page, errors } = await open(context)
    const got = await page.evaluate(async input => (await import('/js/job.js')).job(input), input)
    assert.deepEqual(errors, [])
    await context.close()
    return got
  }

  await check('the line lost after 31 of 56: paused and no claim', async () => {
    // The newest run first, so the line is lost when 31 have answered.
    const got = await inPage({ pkg: 'jar', code: 'm.v' }, (pkg, v) => Number(v.split('.')[2]) >= 25 ? 'export default { v: 1 }' : null)
    assert.deepEqual([got.end, got.exit, got.answers, got.bug, got.link], ['paused', 3, [], null, null])
    assert.equal(got.headline, 'The connection stopped after 31 of 56 releases. What you see is only that part.')
  })

  await check('npm that cannot be reached is 3 and not wrong input', async () => {
    for (const [status, said] of [[429, 'npm asks us to slow down. Try again in a minute.'], [500, 'npm asks us to slow down. Try again in a minute.']]) {
      const got = await inPage({ pkg: 'jar', code: 'm' }, () => null, { jar: status })
      assert.deepEqual([got.end, got.exit, got.headline], ['down', 3, said], String(status))
    }
  })

  await check('a typo and a random answer', async () => {
    const release = () => 'export default { v: 1 }'
    const typo = await inPage({ pkg: 'jar', code: 'm.(' }, release)
    const random = await inPage({ pkg: 'jar', code: 'Math.random()' }, release)
    assert.deepEqual([typo.exit, typo.end, random.exit, random.end], [2, 'input', 3, 'unsure'])
    assert.match(typo.headline, /^Your code has a typo/)
  })
}
