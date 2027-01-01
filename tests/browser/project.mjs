// Part 3 and the check that writes the bug file.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fake, meta, open, text, frames } from './fake.mjs'
import { confirm } from '../../tools/confirm.mjs'
import { PROJECT } from '../../js/words.js'

const bugs = JSON.parse(readFileSync(new URL('../../bugs/checked.json', import.meta.url)))

const lock = packages => JSON.stringify({ lockfileVersion: 3, packages: Object.fromEntries(Object.entries(packages).map(([name, version]) => [`node_modules/${name}`, { version }])) })

export default async function ({ browser, check }) {
  async function project() {
    const context = await browser.newContext()
    const net = await fake(context, { packages: {}, release: () => null })
    const opened = await open(context, '#see=project')
    await opened.page.waitForTimeout(400)
    const look = async paste => {
      await opened.page.fill('#projectText', paste)
      await opened.page.getByRole('button', { name: 'Look for bugs' }).click()
      return text(opened.page, '#projectSay')
    }
    return { context, net, look, ...opened }
  }

  await check('a pasted lockfile is read without one request', async () => {
    const { context, page, net, look, errors } = await project()
    const before = net.seen.length
    assert.equal(await look(lock({ lodash: '4.17.15', minimist: '1.2.8', left: '1.0.0' })), '1 known bug lives in your project.')
    assert.deepEqual(net.seen.slice(before), [])
    assert.deepEqual(await page.locator('#projectBody > p').allTextContents(), ['We read 3 packages. We have bugs for 2 of them and know nothing about the rest.'])
    const cards = page.locator('#projectBody .cards > li')
    assert.equal(await cards.count(), 2)
    assert.equal(await cards.first().textContent(), `A key named __proto__ changes every objectlodash 4.17.15The bug is alive in it.The reportRun it here${PROJECT.checkedOn(bugs.find(bug => bug.pkg === 'lodash').checkedOn)}`)
    assert.equal(await cards.first().locator('a').getAttribute('rel'), 'noreferrer')
    assert.match(await cards.nth(1).textContent(), /minimist 1\.2\.8This bug is not in it\./)
    assert.equal(await look(lock({ lodash: '99.0.0' })), "We can't say for 1 known bug. Read what we found.")
    assert.match(await cards.first().textContent(), /Newer than our list, or not checked yet\./)
    assert.equal(await look(lock({ react: '19.0.0' })), 'None of our 3 bugs was found. That does not mean your project is safe.')
    assert.equal(await look('{"dependencies":'), 'This file is cut off or broken.')
    assert.equal(await look('hello'), "We can't read this file yet. We can read package.json, package-lock.json, yarn.lock and pnpm-lock.yaml.")
    assert.deepEqual(errors, [])
    await context.close()
  })

  await check('a package named __proto__ changes nothing', async () => {
    const { context, page, look, errors } = await project()
    const said = await look('{"name":"x","dependencies":{"__proto__":"1.0.0","constructor":"1.0.0","lodash":"^4.17.15"}}')
    assert.equal(said, '1 known bug may live in your project.')
    assert.equal(await page.evaluate(() => ({}).range ?? ({}).name ?? 'clean'), 'clean')
    assert.deepEqual(errors, [])
    await context.close()
  })

  await check('a chosen file is read and Run it here fills part 1 without running', async () => {
    const { context, page, net } = await project()
    await page.setInputFiles('#projectFile', { name: 'package-lock.json', mimeType: 'application/json', buffer: Buffer.from(lock({ minimist: '0.0.8' })) })
    await page.waitForFunction(() => document.querySelector('#projectText').value)
    await page.getByRole('button', { name: 'Look for bugs' }).click()
    await page.getByRole('button', { name: 'Run it here' }).click()
    await page.waitForSelector('#life h1', { state: 'visible' })
    assert.deepEqual([await page.inputValue('#lifePkg'), await page.inputValue('#lifeReleases'), await page.inputValue('#lifeLine')], ['minimist', '0', "(m(['--__proto__.jar','1']), ({}).jar) === undefined"])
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
