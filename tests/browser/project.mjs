// Part 3 and the check that writes the bug file.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fake, meta, open, text, frames, settled, HOME } from './fake.mjs'
import { confirm } from '../../tools/confirm.mjs'
import { PROJECT } from '../../js/words.js'

const bugs = JSON.parse(readFileSync(new URL('../../bugs/checked.json', import.meta.url)))
const MANIFEST = 'Paste your package.json too, so we know which packages are yours.'
const SEE = 'npm and jsDelivr see which packages you ask for.'
const CLOSE = 'A name that stays can still behave in another way. Only running your own code shows that.'

const lock = packages => JSON.stringify({ lockfileVersion: 3, packages: Object.fromEntries(Object.entries(packages).map(([name, version]) => [`node_modules/${name}`, { version }])) })
const mine = dependencies => JSON.stringify({ name: 'x', dependencies })
const names = (...list) => list.map(n => `export const ${n} = 1`).join('; ')
const NO_BUILD = { status: 500, body: 'Failed to bundle' }

const PACKAGES = {
  uuid: meta(['9.0.0', '13.0.0']), axios: meta(['1.0.0', '1.7.0']), commander: meta(['9.0.0', '14.0.0']),
  zod: meta(['3.22.4', '4.1.5']), lodash: meta(['4.17.15', '4.17.21'])
}
const RELEASE = (pkg, v) => {
  if (pkg === 'commander') return NO_BUILD
  if (pkg === 'zod') return v === '3.22.4' ? names('ZodEffects', 'late', 'string', 'email') : names('string', 'email', 'z')
  return names('pick', 'get')
}
const ALL = mine({ uuid: '^9.0.0', axios: '1.7.0', commander: '9.0.0', zod: '^3.22.4', ghost: '1.0.0', lodash: '4.17.15' })

export async function setup(browser, packages = PACKAGES, release = RELEASE) {
  const context = await browser.newContext()
  const net = await fake(context, { packages: { ...packages }, release })
  const opened = await open(context, '#see=project')
  opened.page.setDefaultTimeout(8000)
  const { page } = opened
  // What npm and jsDelivr were asked for.
  const asked = () => net.seen.filter(u => !u.startsWith(HOME))
  const registry = () => asked().filter(u => u.includes('registry.npmjs.org')).map(u => decodeURIComponent(new URL(u).pathname.slice(1)))
  const look = async paste => {
    await page.fill('#projectText', paste)
    await page.click('#projectGo')
    await settled(page, '#projectGo')
    return text(page, '#projectSay')
  }
  const rows = () => page.locator('#projectRows > li > p.what').allTextContents()
  return { context, net, asked, registry, look, rows, ...opened }
}

export default async function ({ browser, check }) {
  const project = () => setup(browser, {}, () => null)

  await check('the names are listed and nothing is asked before the press', async () => {
    const { context, page, asked, registry, errors } = await setup(browser)
    await page.fill('#projectText', mine({ zod: '^3.22.4', uuid: '^9.0.0', '@acme/secret': '1.0.0', local: 'file:../x' }))
    await page.waitForTimeout(500)
    assert.equal(await text(page, '#projectSee'), SEE)
    assert.deepEqual(await page.locator('#projectAsk button').allTextContents(), ['zod', 'uuid', '@acme/secret'])
    assert.match(await text(page, '#projectAsk'), /We will ask for these 3 names\..*Not asked for: local\./s)
    assert.deepEqual(asked(), [])
    await page.getByRole('button', { name: 'Leave out @acme/secret' }).click()
    assert.equal(await page.getByRole('button', { name: 'Leave out @acme/secret' }).getAttribute('aria-pressed'), 'true')
    assert.match(await text(page, '#projectAsk'), /We will ask for these 2 names\./)
    assert.deepEqual(asked(), [])
    await page.click('#projectGo')
    await settled(page, '#projectGo')
    assert.deepEqual(registry(), ['zod', 'uuid'])
    assert.equal(asked().length, 6, 'two from npm and both releases of each from jsDelivr')
    assert.ok(!asked().some(u => /acme|local/.test(u)), asked().join())
    assert.deepEqual(errors, [])
    await context.close()
  })

  await check('one row for each package, worst first, and a summary that claims only what ran', async () => {
    const { context, page, look, rows, errors } = await setup(browser)
    assert.equal(await look(ALL), '1 of 6 packages loses names. 2 lose nothing. 1 has the newest release already. 1 could not run. We can\'t say for 1.')
    assert.deepEqual(await rows(), [
      'zod, from 3.22.4 to 4.1.5. 2 names are gone.',
      'lodash, 4.17.15 to 4.17.21. Nothing is gone.',
      "commander, 9.0.0 to 14.0.0. Could not run in a browser. We don't know what is gone.",
      'ghost. npm does not know it.',
      'uuid, from 9.0.0 to 13.0.0. Nothing is gone.',
      'axios, 1.7.0. You have the newest one.'
    ])
    assert.deepEqual(await page.locator('#projectRows > li').first().locator('.gone li').allTextContents(), ['ZodEffects', 'late'])
    const bug = page.locator('#projectRows > li').nth(1).locator('.bugs')
    assert.match(await bug.textContent(), /^1 known bug.*The bug is alive in it\..*Run it here/s)
    assert.equal(await text(page, '#projectClose'), CLOSE)
    assert.match(await text(page, '#projectBody'), /the oldest release your range allows/)
    assert.doesNotMatch(await text(page, '#project'), /\bsafe\b/i)
    assert.equal(await frames(page), 0)
    assert.equal(await page.locator('#projectRows .go').count(), 1)
    assert.deepEqual(errors, [])
    await context.close()
  })

  await check('a yarn lockfile asks for your package.json', async () => {
    const { context, page, asked, registry } = await setup(browser)
    assert.equal(await page.locator('#projectManifest').isVisible(), false)
    await page.fill('#projectText', '# yarn lockfile v1\n\nuuid@^9.0.0:\n  version "9.0.0"\n')
    assert.match(await text(page, '#projectForm'), new RegExp(MANIFEST.replace(/\./g, '\\.')))
    await page.click('#projectGo')
    assert.equal(await text(page, '#project .bar [role="alert"]'), MANIFEST)
    assert.deepEqual(asked(), [])
    await page.fill('#projectManifest', mine({ uuid: '^9.0.0' }))
    assert.deepEqual(await page.locator('#projectAsk button').allTextContents(), ['uuid'])
    await page.click('#projectGo')
    await settled(page, '#projectGo')
    assert.deepEqual(registry(), ['uuid'])
    assert.equal(await page.locator('#projectRows > li > p.what').textContent(), 'uuid, 9.0.0 to 13.0.0. Nothing is gone.')
    await context.close()
  })

  const three = { a: meta(['1.0.0', '2.0.0']), b: meta(['1.0.0', '2.0.0']), c: meta(['1.0.0', '2.0.0']) }
  const THREE = mine({ a: '1.0.0', b: '1.0.0', c: '1.0.0' })

  await check('stopped after some: says how many, claims nothing about the rest, then runs the rest', async () => {
    let answer
    const late = new Promise(done => { answer = done })
    const { context, page, registry, rows } = await setup(browser, three, async pkg => { if (pkg === 'c') await late; return names('one') })
    await page.fill('#projectText', THREE)
    await page.click('#projectGo')
    await page.waitForFunction(() => document.querySelectorAll('#projectRows > li > p.what')[1]?.textContent.includes('gone'))
    // A second press right after the first does nothing, so wait it out.
    await page.waitForTimeout(500)
    await page.click('#projectGo')
    await settled(page, '#projectGo')
    assert.equal(await text(page, '#projectSay'), '2 of 3 checked.')
    assert.deepEqual((await rows()).sort(), ['a, 1.0.0 to 2.0.0. Nothing is gone.', 'b, 1.0.0 to 2.0.0. Nothing is gone.', 'c, not checked yet.'])
    assert.deepEqual([await text(page, '#projectGo'), await frames(page)], ['Run the rest', 0])
    answer()
    await page.click('#projectGo')
    await settled(page, '#projectGo')
    assert.equal(await text(page, '#projectSay'), '0 of 3 packages lose names. 3 lose nothing.')
    assert.deepEqual(registry(), ['a', 'b', 'c', 'c'])
    await context.close()
  })

  await check('text that comes back without typing lists its names first', async () => {
    const { context, page, registry } = await setup(browser)
    // A browser puts text back into a field without an input event.
    await page.evaluate(t => { document.querySelector('#projectText').value = t }, mine({ uuid: '^9.0.0' }))
    await page.click('#projectGo')
    await page.waitForTimeout(300)
    assert.equal(await text(page, '#projectNeed'), 'These are the names we will ask for. Read them, then press again.')
    assert.deepEqual([await page.locator('#projectAsk button').allTextContents(), registry()], [['uuid'], []])
    await page.click('#projectGo')
    await settled(page, '#projectGo')
    assert.deepEqual([registry(), await text(page, '#projectNeed')], [['uuid'], ''])
    await context.close()
  })

  await check('a test release and one npm took down are not called the newest', async () => {
    const time = { '1.0.0': '2020-01-01T00:00:00Z', '2.0.0-beta.1': '2020-02-01T00:00:00Z', '1.0.1': '2020-03-01T00:00:00Z' }
    const packages = { early: meta(['1.0.0', '2.0.0-beta.1'], { 'dist-tags': { latest: '1.0.0' } }), pulled: meta(['1.0.0'], { time }) }
    const { context, look, rows } = await setup(browser, packages)
    await look(mine({ early: '2.0.0-beta.1', pulled: '1.0.1' }))
    assert.deepEqual((await rows()).toSorted(), ['early, 2.0.0-beta.1. You have a test release. No finished release is newer.', 'pulled. npm has no 1.0.1 of it.'])
    await context.close()
  })

  await check('a second press starts once', async () => {
    const { context, page, registry } = await setup(browser, three, async () => { await new Promise(done => setTimeout(done, 300)); return names('one') })
    await page.fill('#projectText', THREE)
    await page.dblclick('#projectGo')
    assert.equal(await text(page, '#projectGo'), 'Stop')
    // Between two packages no box is open for a moment, so the count is watched until the end.
    const most = await page.evaluate(async () => {
      let most = 0
      while (document.querySelector('#projectGo').textContent === 'Stop') {
        most = Math.max(most, document.querySelectorAll('iframe').length)
        await new Promise(done => setTimeout(done, 10))
      }
      return most
    })
    assert.equal(most, 1)
    assert.deepEqual(registry(), ['a', 'b', 'c'])
    await context.close()
  })

  await check('npm says slow down: the run pauses with Run the rest', async () => {
    const packages = { ...three, b: 429 }
    const context = await browser.newContext()
    const net = await fake(context, { packages, release: () => names('one') })
    const { page } = await open(context, '#see=project')
    page.setDefaultTimeout(8000)
    await page.fill('#projectText', THREE)
    await page.click('#projectGo')
    await settled(page, '#projectGo')
    assert.equal(await text(page, '#projectSay'), '1 of 3 checked.')
    assert.match(await text(page, '#projectBody'), /npm asks us to slow down\./)
    assert.equal(await text(page, '#projectGo'), 'Run the rest')
    assert.ok(!net.seen.some(u => u.endsWith('/c')), 'c was not asked for')
    packages.b = three.b
    await page.click('#projectGo')
    await settled(page, '#projectGo')
    assert.equal(await text(page, '#projectSay'), '0 of 3 packages lose names. 3 lose nothing.')
    await context.close()
  })

  await check('jsDelivr says slow down: the run pauses too', async () => {
    const { context, page, look, rows } = await setup(browser, three, pkg => pkg === 'b' ? { status: 429, body: '' } : names('one'))
    assert.equal(await look(THREE), '1 of 3 checked.')
    assert.match(await text(page, '#projectBody'), /jsDelivr asks us to slow down\./)
    assert.equal(await text(page, '#projectGo'), 'Run the rest')
    assert.deepEqual((await rows()).filter(r => r.endsWith('not checked yet.')), ['b, not checked yet.', 'c, not checked yet.'])
    await context.close()
  })

  await check('leaving stops the run, a changed file takes the result away and nothing is stored', async () => {
    const { context, page, rows } = await setup(browser, three, async pkg => pkg === 'b' ? new Promise(() => {}) : names('one'))
    await page.fill('#projectText', THREE)
    await page.click('#projectGo')
    await page.waitForFunction(() => document.querySelector('#projectRows > li > p.what')?.textContent.includes('gone'))
    await page.waitForSelector('iframe', { state: 'attached' })
    assert.equal(await frames(page), 1)
    await page.click('nav a[data-see="life"]')
    await page.waitForFunction(() => !document.querySelector('iframe'))
    await page.click('nav a[data-see="project"]')
    assert.equal(await text(page, '#projectSay'), '1 of 3 checked.')
    await page.fill('#projectText', THREE + ' ')
    assert.deepEqual([await text(page, '#projectSay'), await rows(), await text(page, '#projectGo'), await page.locator('#projectClose').isVisible()], ['', [], 'Check my packages', false])
    await page.click('#projectGo')
    await page.waitForSelector('iframe', { state: 'attached' })
    await page.fill('#projectText', '')
    await page.waitForTimeout(400)
    assert.deepEqual([await frames(page), await text(page, '#projectSay'), await rows()], [0, '', []])
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie]), [0, 0, ''])
    await context.close()
  })

  await check('Check a line opens the update form filled in, and old update links open in My project', async () => {
    const { context, page, look, asked, rows } = await setup(browser)
    await look(mine({ zod: '^3.22.4' }))
    const before = asked().length
    await page.locator('#projectRows > li').getByRole('button', { name: 'Check a line' }).click()
    await page.waitForSelector('#update h1', { state: 'visible' })
    assert.deepEqual([await page.inputValue('#updatePkg'), await page.inputValue('#updateFrom'), await page.inputValue('#updateTo')], ['zod', '3.22.4', '4.1.5'])
    const current = () => page.locator('nav a[aria-current="page"]').allTextContents()
    assert.deepEqual([await page.locator('nav a').allTextContents(), await current()], [['Find the release', 'My project', 'Known bugs'], ['My project']])
    await page.click('#update .back')
    await page.waitForSelector('#project h1', { state: 'visible' })
    assert.equal((await rows()).length, 1)
    assert.equal(asked().length, before)
    await page.goto(`${HOME}#see=update&pkg=jar&from=1.0.0&to=&code=m()`)
    await page.waitForFunction(() => document.querySelector('#updatePkg').value === 'jar')
    assert.deepEqual([await page.locator('#update').isVisible(), await current()], [true, ['My project']])
    await context.close()
  })

  await check('on a phone the headline and the first row are in view, while it runs and at the end', async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    // Twelve names make a long list, so the headline starts far down the first screen.
    const many = Array.from({ length: 12 }, (_, i) => `some-package-${i}`)
    const packages = Object.fromEntries(many.map(name => [name, meta(['1.0.0', '2.0.0'])]))
    await fake(context, { packages, release: async () => { await new Promise(done => setTimeout(done, 700)); return names('one') } })
    const { page } = await open(context, '#see=project')
    page.setDefaultTimeout(8000)
    await page.fill('#projectText', mine(Object.fromEntries(many.map(name => [name, '1.0.0']))))
    const seen = () => page.evaluate(() => {
      const top = selector => document.querySelector(selector).getBoundingClientRect()
      const bar = document.querySelector('#project .bar')
      const floor = innerHeight - (getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight : 0)
      return { headline: Math.round(top('#projectSay').top), row: Math.round(top('#projectRows > li').bottom), floor }
    })
    const inView = ({ headline, row, floor }, when) =>
      assert.ok(headline >= 0 && row <= floor, `${when} the headline is at ${headline} and the first row ends at ${row} of ${floor}`)
    await page.locator('#projectGo').tap()
    await page.waitForSelector('#projectBody progress')
    await page.waitForTimeout(1200)
    const start = await seen()
    inView(start, 'while it runs')
    // Scroll back so the headline stands low, as it does for someone who went up to look at the list.
    await page.evaluate(() => scrollBy(0, document.querySelector('#projectSay').getBoundingClientRect().top - 660))
    await settled(page, '#projectGo')
    await page.waitForTimeout(1200)
    const end = await seen()
    inView(end, 'with the result')
    await context.close()
    return `headline at ${start.headline}, then ${end.headline}`
  })

  await check('a pasted lockfile is read without one request', async () => {
    const { context, page, asked, errors } = await project()
    const look = async paste => {
      await page.fill('#projectText', paste)
      await page.click('#projectGo')
      await settled(page, '#projectGo')
      return text(page, '#projectSay')
    }
    assert.equal(await look(lock({ lodash: '4.17.15', minimist: '1.2.8', left: '1.0.0' })), '1 known bug lives in your project.')
    assert.equal(await text(page, '#project .bar [role="alert"]'), MANIFEST)
    const cards = page.locator('#projectDeep .cards > li')
    assert.equal(await cards.count(), 2)
    assert.equal(await cards.first().textContent(), `A key named __proto__ changes every objectlodash 4.17.15The bug is alive in it.The reportRun it here${PROJECT.checkedOn(bugs.find(bug => bug.pkg === 'lodash').checkedOn)}`)
    assert.equal(await cards.first().locator('a').getAttribute('rel'), 'noreferrer')
    assert.match(await cards.nth(1).textContent(), /minimist 1\.2\.8This bug is not in it\./)
    assert.equal(await look(lock({ lodash: '99.0.0' })), "We can't say for 1 known bug. Read what we found.")
    assert.match(await cards.first().textContent(), /Newer than our list, or not checked yet\./)
    assert.equal(await look(lock({ react: '19.0.0' })), '')
    assert.equal(await look('{"dependencies":'), 'This file is cut off or broken.')
    assert.equal(await look('hello'), "We can't read this file yet. We can read package.json, package-lock.json, yarn.lock and pnpm-lock.yaml.")
    assert.deepEqual(asked(), [])
    assert.deepEqual(errors, [])
    await context.close()
  })

  await check('a package named __proto__ changes nothing', async () => {
    const { context, page, look, registry, errors } = await project()
    await look('{"name":"x","dependencies":{"__proto__":"1.0.0","constructor":"1.0.0","lodash":"^4.17.15"}}')
    assert.deepEqual(registry(), ['constructor', 'lodash'])
    assert.match(await text(page, '#projectAsk'), /Not asked for: __proto__\./)
    assert.match(await text(page, '#projectRows'), /1 known bug may be in it\./)
    assert.equal(await page.evaluate(() => ({}).range ?? ({}).name ?? 'clean'), 'clean')
    assert.deepEqual(errors, [])
    await context.close()
  })

  await check('a chosen file is read and Run it here fills part 1 without running', async () => {
    const { context, page, net } = await project()
    await page.setInputFiles('#projectFile', { name: 'package-lock.json', mimeType: 'application/json', buffer: Buffer.from(lock({ minimist: '0.0.8' })) })
    await page.waitForFunction(() => document.querySelector('#projectText').value)
    await page.click('#projectGo')
    await page.getByRole('button', { name: 'Run it here' }).click()
    await page.waitForSelector('#life h1', { state: 'visible' })
    assert.deepEqual([await page.inputValue('#lifePkg'), await page.inputValue('#lifeReleases'), await page.inputValue('#lifeCode')], ['minimist', '0', "(m(['--__proto__.jar','1']), ({}).jar) === undefined"])
    await page.waitForTimeout(400)
    assert.deepEqual(net.outside(), [])
    assert.equal(await frames(page), 0)
    await context.close()
  })

  await check('confirm writes only when every bug holds', async () => {
    const context = await browser.newContext()
    await fake(context, { packages: { jar: meta(['1.0.0', '1.0.1']), fine: meta(['1.0.0', '1.0.1']) }, release: (pkg, v) => `export default () => ${pkg === 'fine' || v === '1.0.0'}` })
    const { page } = await open(context)
    const dir = mkdtempSync(join(tmpdir(), 'issuetwin-'))
    const list = join(dir, 'list.json'), out = join(dir, 'checked.json'), said = []
    const entry = id => ({ id, pkg: id, title: id, want: 'true', line: 'm()', source: 'https://example.org/', reportFixed: {} })
    const go = (ids, options) => {
      writeFileSync(list, JSON.stringify(ids.map(entry)))
      return confirm({ page, list, out, log: line => said.push(line), ...options })
    }
    try {
      assert.equal(await go(['jar']), true)
      const first = readFileSync(out)
      assert.deepEqual(JSON.parse(first)[0].releases, { '1.0.0': 'ok', '1.0.1': 'bug' })
      assert.equal(await go(['jar', 'fine']), false)
      assert.match(said.at(-1), /^fine: it needs at least one release with the bug and one healthy/)
      assert.ok(readFileSync(out).equals(first), 'byte for byte the same')
      writeFileSync(out, String(first).replace('"1.0.1": "bug"', '"1.0.1": "ok"'))
      const edited = readFileSync(out)
      assert.equal(await go(['jar']), false)
      assert.ok(said.includes('jar 1.0.1: was ok, is bug'))
      assert.ok(readFileSync(out).equals(edited))
      assert.equal(await go(['jar'], { accept: true }), true)
      assert.equal(JSON.parse(readFileSync(out))[0].releases['1.0.1'], 'bug')
      assert.deepEqual(readdirSync(dir).sort(), ['checked.json', 'list.json'])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
    await context.close()
  })
}
