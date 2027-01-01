// The command with a stand in for Chrome. The real one runs in tests/browser/command.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fakeChrome, scratch } from './fake-chrome.mjs'
import { check } from '../tools/run.mjs'

const COMMAND = fileURLToPath(new URL('../bin/issuetwin.mjs', import.meta.url))
const DONE = {
  end: 'done', exit: 1, package: 'jar', releases: { from: '1.0.0', to: '1.0.3', count: 4 }, headline: 'Born in 1.0.2. Still alive.', lines: [],
  bug: { since: '1.0.2', gone: null, alive: true, sure: true },
  answers: [{ from: '1.0.0', to: '1.0.1', count: 2, bug: false, output: 'true' }, { from: '1.0.2', to: '1.0.3', count: 2, bug: true, output: 'false' }],
  couldNotRun: [], next: { kind: 'file' }, link: 'https://issuetwin.pages.dev/#x'
}
const seen = fake => JSON.parse(readFileSync(fake.log, 'utf8'))
const alive = pid => { try { return process.kill(pid, 0) } catch { return false } }
const until = async found => {
  for (let i = 0; i < 200; i++) {
    try { if (found()) return } catch {}
    await new Promise(done => setTimeout(done, 50))
  }
  throw Error('waited too long')
}
const leftovers = dir => readdirSync(dir).filter(n => n.startsWith('issuetwin-'))

// temp is where the Chrome profile goes, so a folder left behind can be seen.
function start(args, { chrome, input = '', temp = scratch(), env = {} } = {}) {
  const child = spawn(process.execPath, [COMMAND, ...args], { env: { ...process.env, CHROME_PATH: chrome, TMPDIR: temp, ...env } })
  let out = '', err = ''
  child.stdout.on('data', d => out += d)
  child.stderr.on('data', d => err += d)
  child.stdin.end(input)
  const done = new Promise(resolve => child.on('close', exit => resolve({ exit, out, err, temp })))
  return { child, done, temp }
}
const codeFile = (code = 'm.ok()') => { const path = join(scratch(), 'bug.js'); writeFileSync(path, code); return path }

test('lines: the headline, one line for each answer and the link', async () => {
  const fake = fakeChrome({ reply: DONE })
  const { exit, out, temp } = await start(['jar', codeFile()], { chrome: fake.path }).done
  assert.equal(out, 'Born in 1.0.2. Still alive.\n1.0.0 to 1.0.1, 2 releases: true\n1.0.2 to 1.0.3, 2 releases: false (the bug)\nhttps://issuetwin.pages.dev/#x\n')
  assert.equal(exit, 1)
  assert.deepEqual(leftovers(temp), [])
  assert.ok(!alive(seen(fake).pid))
})

test('json: one object with the fields in their order, and code from stdin', async () => {
  const fake = fakeChrome({ reply: DONE })
  const { exit, out } = await start(['jar', '-', '--releases', 'all', '--json'], { chrome: fake.path, input: 'm.one()\n' }).done
  const got = JSON.parse(out)
  assert.deepEqual(Object.keys(got), ['tool', 'version', 'package', 'releases', 'end', 'headline', 'lines', 'bug', 'answers', 'couldNotRun', 'next', 'link'])
  assert.deepEqual([got.tool, got.bug.since, got.answers.length, exit], ['issuetwin', '1.0.2', 2, 1])
  assert.match(seen(fake).asked, /"pkg":"jar","code":"m\.one\(\)\\n","releases":"all"/)
})

test('a release cannot steer the terminal', async () => {
  const reply = { ...DONE, headline: 'a\u001b[2Jb\u009bc\u202ed', answers: [{ ...DONE.answers[0], output: 'x\ry\u001b]0;title\u0007' }] }
  const plain = await start(['jar', codeFile()], { chrome: fakeChrome({ reply }).path }).done
  assert.doesNotMatch(plain.out, /[\u001b\u0007\u009b\u202e\r]/)
  const json = await start(['jar', codeFile(), '--json'], { chrome: fakeChrome({ reply }).path }).done
  assert.doesNotMatch(json.out, /[\u001b\u0007\u009b\u202e\r]/)
  assert.equal(JSON.parse(json.out).headline, reply.headline)
})

test('wrong input ends with 2 before any browser starts', async () => {
  const file = codeFile(), fake = fakeChrome({ reply: DONE })
  const wrong = [[], ['jar'], ['jar', file, 'more'], ['jar', file, '--releases', 'new'], ['jar', file, '--from', '4.x'], ['jar', file, '--from', '1.0.0', '--releases', 'all'],
    ['jar', file, '--nope'], ['jar', '/nowhere/bug.js'], ['jar', codeFile('x'.repeat(200001))]]
  for (const args of wrong) {
    const { exit, out, err } = await start(args, { chrome: fake.path }).done
    assert.deepEqual([exit, out], [2, ''], args.join(' ').slice(0, 80))
    assert.ok(err.length > 10)
  }
  assert.ok(!existsSync(fake.log))
})

test('no Chrome and a Chrome that does not start end with 3', async () => {
  const none = await start(['jar', codeFile()], { chrome: '/nowhere/chrome' }).done
  assert.deepEqual([none.exit, none.err], [3, 'No Chrome, Edge or Brave found. Set CHROME_PATH to one.\n'])
  for (const chrome of [codeFile('not a program'), '/usr/bin/false']) {
    const { exit, err, temp } = await start(['jar', codeFile()], { chrome }).done
    assert.deepEqual([exit, err, leftovers(temp)], [3, 'Chrome did not start.\n', []], chrome)
  }
})

test('a browser that answers nonsense ends with 3 and not with 1', async () => {
  const path = join(scratch(), 'chrome')
  writeFileSync(path, "#!/usr/bin/env node\nrequire('fs').writeSync(4, 'oops\\0')\nsetInterval(() => {}, 1000)\n", { mode: 0o755 })
  const { exit, err, temp } = await start(['jar', codeFile()], { chrome: path }).done
  assert.deepEqual([exit, err, leftovers(temp)], [3, 'Chrome did not start.\n', []])
})

test('Ctrl C ends Chrome and removes its folder', async () => {
  const fake = fakeChrome(), run = start(['jar', codeFile(), '--json'], { chrome: fake.path })
  await until(() => seen(fake).asked)
  assert.equal(leftovers(run.temp).length, 1)
  run.child.kill('SIGINT')
  const { exit, out } = await run.done
  assert.deepEqual([exit, JSON.parse(out).end, leftovers(run.temp), alive(seen(fake).pid)], [3, 'stopped', [], false])
})

test('a Chrome killed from outside ends with 3 and leaves nothing waiting', async () => {
  const fake = fakeChrome(), run = start(['jar', codeFile()], { chrome: fake.path })
  await until(() => seen(fake).asked)
  process.kill(seen(fake).pid, 'SIGKILL')
  const { exit, err } = await run.done
  assert.deepEqual([exit, err, leftovers(run.temp)], [3, 'Chrome closed before the run was over.\n', []])
})

test('the whole run has a time limit', async () => {
  const fake = fakeChrome()
  const got = await check({ pkg: 'jar', code: 'm' }, { chrome: fake.path, limit: 1500 })
  assert.deepEqual([got.end, got.exit, got.headline], ['timeout', 3, 'Stopped after 10 minutes. So we claim nothing.'])
  await until(() => !alive(seen(fake).pid))
})

test('four at once, each with its own folder and port', async () => {
  const temp = scratch(), fakes = [1, 2, 3, 4].map(() => fakeChrome({ reply: DONE }))
  const all = await Promise.all(fakes.map(fake => start(['jar', codeFile()], { chrome: fake.path, temp }).done))
  assert.deepEqual(all.map(r => r.exit), [1, 1, 1, 1])
  assert.equal(new Set(fakes.map(f => seen(f).argv.find(a => a.startsWith('--user-data-dir=')))).size, 4)
  assert.deepEqual(leftovers(temp), [])
})

test('Chrome gets no token and never runs without its sandbox', async () => {
  const fake = fakeChrome({ reply: DONE })
  await start(['jar', codeFile()], { chrome: fake.path, env: { GITHUB_TOKEN: 'secret-token', NPM_TOKEN: 'another' } }).done
  const { env, argv } = seen(fake)
  // macOS puts its own text encoding name into every process.
  assert.deepEqual(Object.keys(env).filter(k => k !== '__CF_USER_TEXT_ENCODING').sort(), ['HOME', 'PATH'])
  assert.ok(argv.includes('--headless=new') && !argv.some(a => /no-sandbox|disable-setuid|disable-web-security|remote-debugging-port/.test(a)))
})
