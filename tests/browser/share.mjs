// The share link, the copy text and the picture.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { fake, meta, open, run, settled, text, frames, HOME } from './fake.mjs'
import { write } from '../../js/link.js'

const list = ['1.0.0', '1.0.1', '1.0.2']
const SHARED = 'Somebody sent you this code. Read it first. It runs only when you press the button.'
const life = (code, extra) => write({ see: 'life', way: 'true', pkg: 'jar', major: '1', want: 'true', codes: [code], ...extra })

export default async function ({ browser, check }) {
  async function setup(hash, release = () => 'export default () => true') {
    const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true })
    const net = await fake(context, { packages: { jar: meta(list) }, release })
    const dialogs = []
    const opened = await open(context, hash)
    opened.page.on('dialog', d => { dialogs.push(d.message()); d.dismiss() })
    return { context, net, dialogs, ...opened }
  }

  await check('a shared link fills the form and asks for nothing', async () => {
    const code = '</textarea><img src=x onerror=alert(1)>\nm()'
    const { context, page, net, dialogs, errors } = await setup(life(code))
    await page.waitForTimeout(500)
    assert.equal(await text(page, '#life .banner'), SHARED)
    assert.deepEqual([await page.inputValue('#lifePkg'), await page.inputValue('#lifeLine'), await page.inputValue('#lifeReleases')], ['jar', code, '1'])
    assert.equal(await page.locator('main img:not([src="img/beetle.webp"])').count(), 0)
    assert.deepEqual(net.outside(), [])
    await page.goto(HOME + write({ see: 'update', pkg: 'jar', from: '1.0.0', to: '', codes: ['m()', code] }))
    await page.waitForTimeout(500)
    assert.equal(await text(page, '#update .banner'), SHARED)
    assert.deepEqual(await page.locator('#updateLines textarea').evaluateAll(all => all.map(a => a.value)), ['m()', code])
    assert.deepEqual(net.outside(), [])
    assert.deepEqual([dialogs, errors], [[], []])
    await context.close()
  })

  await check('hidden characters and broken links are refused', async () => {
    const { context, page, net } = await setup(life('m()\u202E'))
    assert.equal(await text(page, '#life .banner'), 'This link holds hidden characters, so we did not open it.')
    assert.deepEqual([await page.inputValue('#lifePkg'), await page.inputValue('#lifeLine')], ['', ''])
    await page.goto(`${HOME}#see=life&way=true&pkg=jar@1&code=1`)
    await page.waitForFunction(() => document.querySelector('#life .banner').textContent === 'This link is broken.')
    assert.deepEqual(net.outside(), [])
    await context.close()
  })

  await check('copy says Copied for a moment and the link opens the same form', async () => {
    const { context, page } = await setup()
    await run(page, { pkg: 'jar', code: 'm() === true' })
    await settled(page)
    const issue = page.getByRole('button', { name: 'Copy for the GitHub issue' })
    await issue.click()
    const button = page.locator('#lifeBody .after button').first()
    // The clipboard answers a moment later.
    await page.waitForFunction(() => document.querySelector('#lifeBody .after button').textContent === 'Copied', null, { timeout: 2000 })
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    assert.match(copied, /^\*\*Healthy in every 1\.x release\.\*\*\n\n[\s\S]*```js\nm\(\) === true\n```\n\nRun in Chrome \d+, time zone \S+, \d+ \w+ \d{4}\.$/)
    await page.waitForTimeout(1700)
    assert.equal(await button.textContent(), 'Copy for the GitHub issue')
    await page.getByRole('button', { name: 'Copy the link' }).click()
    const link = await page.evaluate(() => navigator.clipboard.readText())
    const other = await open(context, link.slice(HOME.length))
    assert.deepEqual([await other.page.inputValue('#lifePkg'), await other.page.inputValue('#lifeLine'), await other.page.inputValue('#lifeReleases')], ['jar', 'm() === true', '1'])
    await context.close()
  })

  await check('All releases stays All releases in the link', async () => {
    const { context, page } = await setup()
    await page.selectOption('#lifeReleases', 'all')
    await run(page, { pkg: 'jar', code: 'm()' })
    await settled(page)
    await page.getByRole('button', { name: 'Copy the link' }).click()
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /&major=all&/)
    await context.close()
  })

  await check('a refused clipboard shows the text to copy', async () => {
    const { context, page } = await setup()
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(Error('no')) })
    await run(page, { pkg: 'jar', code: 'm()' })
    await settled(page)
    await page.getByRole('button', { name: 'Copy the link' }).click()
    const area = page.getByLabel('Copy it from here')
    assert.ok(await area.isVisible())
    assert.ok((await area.inputValue()).startsWith(`${HOME}#see=life&way=true&pkg=jar`))
    await context.close()
  })

  await check('the picture is a 1200 by 630 PNG', async () => {
    const { context, page, errors } = await setup('', (pkg, v) => `export default () => ${v !== '1.0.1'}`)
    await run(page, { pkg: 'jar', code: 'm()' })
    await settled(page)
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download the picture' }).click()])
    assert.equal(download.suggestedFilename(), 'issuetwin-jar.png')
    mkdirSync('shots', { recursive: true })
    await download.saveAs('shots/picture-small.png')
    const png = readFileSync('shots/picture-small.png')
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630])
    assert.deepEqual(errors, [])
    await context.close()
  })

  await check('code too long for a link has no link button', async () => {
    const { context, page } = await setup()
    await run(page, { pkg: 'jar', code: `m() // ${'x'.repeat(6000)}` })
    await settled(page)
    assert.equal(await page.getByRole('button', { name: 'Copy the link' }).count(), 0)
    assert.equal(await page.getByRole('button', { name: 'Copy for the GitHub issue' }).count(), 1)
    await context.close()
  })

  await check('an answer that changes by itself cannot be copied or pictured', async () => {
    const { context, page } = await setup()
    await page.check('input[value="changes"]')
    await page.fill('#lifePkg', 'jar')
    await page.fill('#lifeCode', 'Math.random()')
    await page.click('#lifeGo')
    await settled(page)
    assert.equal(await text(page, '#lifeSay'), 'This code gives a different answer each time.')
    assert.deepEqual(await page.locator('#lifeBody .after button').allTextContents(), [])
    await context.close()
  })

  await check('a new link stops the run in progress', async () => {
    const { context, page } = await setup('', async () => { await new Promise(done => setTimeout(done, 1200)); return 'export default () => true' })
    await run(page, { pkg: 'jar', code: 'm()' })
    await page.waitForTimeout(600)
    assert.equal(await frames(page), 1)
    await page.goto(HOME + life('m(2)'))
    await page.waitForTimeout(1500)
    assert.equal(await frames(page), 0)
    assert.deepEqual([await text(page, '#lifeSay'), await text(page, '#lifeBody'), await text(page, '#lifeGo'), await page.inputValue('#lifeLine')], ['', '', 'Run it', 'm(2)'])
    await context.close()
  })
}
