// No claim is made before the answers that matter came out the same twice.
import assert from 'node:assert/strict'
import { fake, meta, open, run, settled, text } from './fake.mjs'

const RANDOM = 'This code gives a different answer each time.'
const list = n => Array.from({ length: n }, (_, i) => `1.0.${i}`)
const gives = v => `export default Object.assign(() => 1, { v: ${v} })`

export default async function ({ browser, check }) {
  // answer(patch, time) is what a release holds the time it is asked for.
  async function setup(answer, count = 5) {
    const context = await browser.newContext(), times = {}
    await fake(context, {
      packages: { jar: meta(list(count)) },
      release: async (pkg, v) => {
        times[v] = (times[v] ?? 0) + 1
        const got = await answer(Number(v.split('.')[2]), times[v])
        if (got === 'missing') return { status: 404, body: '' }
        if (got === 'busy') return { status: 429, body: '' }
        if (got === 'loop') return "export default Object.defineProperty(() => 1, 'v', { get() { for (;;) {} } })"
        return got === 'hang' ? new Promise(() => {}) : got === null ? null : gives(got)
      }
    })
    const { page } = await open(context)
    return { context, page, times, asked: () => Object.entries(times).filter(([, n]) => n > 1).map(([v]) => v).sort() }
  }
  const press = async (page, code) => { await run(page, { pkg: 'jar', code }); await settled(page) }
  const noCopy = async (page, at) => assert.equal(await page.locator(`${at} .after button`).count(), 0, 'no copy and no picture')

  await check('one line: the newest and both sides of each change run again', async () => {
    const same = await setup(n => n >= 2)
    await press(same.page, 'm.v')
    assert.equal(await text(same.page, '#lifeSay'), 'First seen in 1.0.0. Gone in 1.0.2.')
    assert.deepEqual(same.asked(), ['1.0.0', '1.0.1', '1.0.2', '1.0.4'])
    assert.equal(await same.page.locator('#lifeBody .after button').count(), 3)
    await same.context.close()

    const other = await setup((n, time) => time > 1 && n === 1 ? true : n >= 2)
    await press(other.page, 'm.v')
    assert.equal(await text(other.page, '#lifeSay'), RANDOM)
    assert.match(await text(other.page, '#lifeBody .notes'), /Take out the current date or the random part/)
    assert.doesNotMatch(await text(other.page, '#lifeBody'), /checked in|lived/)
    await noCopy(other.page, '#lifeBody')
    await other.context.close()
  })

  await check('stopped while running again: no claim, then Run the rest finishes', async () => {
    const { context, page, times } = await setup((n, time) => time === 2 && n === 4 ? 'hang' : n >= 2)
    await run(page, { pkg: 'jar', code: 'm.v' })
    for (let i = 0; i < 100 && times['1.0.4'] !== 2; i++) await page.waitForTimeout(100)
    await page.waitForTimeout(500)
    await page.click('#lifeGo')
    await settled(page)
    assert.equal(await text(page, '#lifeSay'), 'Stopped while we ran it again to be sure. So we claim nothing yet.')
    assert.equal(await text(page, '#lifeGo'), 'Run the rest')
    await noCopy(page, '#lifeBody')
    await page.click('#lifeGo')
    await settled(page)
    assert.equal(await text(page, '#lifeSay'), 'First seen in 1.0.0. Gone in 1.0.2.')
    await context.close()
  })

  await check('where it changed: an answer that differs the second time', async () => {
    const { context, page, asked } = await setup((n, time) => n === 1 && time > 1 ? 9 : n < 2 ? 1 : 2)
    await page.check('input[value="changes"]')
    await page.fill('#lifePkg', 'jar')
    await page.fill('#lifeCode', 'm.v')
    await page.click('#lifeGo')
    await settled(page)
    assert.equal(await text(page, '#lifeSay'), RANDOM)
    assert.deepEqual(asked(), ['1.0.1', '1.0.2', '1.0.4'])
    await noCopy(page, '#lifeBody')
    assert.equal(await page.locator('#lifeBody pre').count(), 0)
    await context.close()
  })

  await check('long outputs that differ get two letters and say they are longer', async () => {
    const { context, page } = await setup(n => n)
    await page.check('input[value="changes"]')
    await page.fill('#lifePkg', 'jar')
    await page.fill('#lifeCode', "'x'.repeat(5000) + (m.v > 2)")
    await page.click('#lifeGo')
    await settled(page)
    assert.equal(await text(page, '#lifeSay'), 'The answer changed once.')
    assert.equal(await page.locator('#lifeBody .answers li', { hasText: 'The output is longer than we show.' }).count(), 2)
    await context.close()
  })

  await check('update: the ends and the breaking release run again', async () => {
    const press = async page => {
      await page.click('nav a[data-see="update"]')
      await page.fill('#updatePkg', 'jar')
      await page.fill('#updateFrom', '1.0.0')
      await page.fill('#updateLines textarea', 'm.v')
      await page.click('#updateGo')
      await settled(page, '#updateGo')
    }
    const same = await setup(n => n < 2, 8)
    await press(same.page)
    assert.equal(await text(same.page, '#updateBody strong'), 'Breaks in 1.0.2.')
    assert.deepEqual(same.asked(), ['1.0.0', '1.0.2', '1.0.7'])
    await same.context.close()

    const other = await setup((n, time) => n === 2 && time > 1 ? true : n < 2, 8)
    await press(other.page)
    assert.equal(await text(other.page, '#updateSay'), RANDOM)
    assert.equal(await other.page.locator('#updateBody strong').count(), 0)
    await noCopy(other.page, '#updateBody')
    await other.context.close()
  })

  await check('every way to import the package works, and a line may end in a semicolon', async () => {
    const { context, page } = await setup(n => n, 2)
    await page.check('input[value="changes"]')
    await page.fill('#lifePkg', 'jar')
    for (const source of ["import m from 'jar'\nm.v", "import * as m from 'jar'\nm.v", "const m = require('jar')\nm.v"]) {
      await page.fill('#lifeCode', source)
      await page.click('#lifeGo')
      await settled(page)
      assert.deepEqual(await page.locator('#lifeBody pre').allTextContents(), ['0', '1'], source)
    }
    await page.check('input[value="true"]')
    await page.fill('#lifeLine', 'm.v >= 0;')
    await page.click('#lifeGo')
    await settled(page)
    assert.equal(await text(page, '#lifeSay'), 'Healthy in every 1.x release.')
    await page.fill('#lifeLine', "import m from 'jar'; m.v")
    await page.click('#lifeGo')
    await settled(page)
    assert.equal(await text(page, '#lifeSay'), 'Leave the import out. The package is already there as m.')
    await context.close()
  })

  await check('the connection or the clock gives up only in the second run', async () => {
    for (const [second, said] of [[null, 'The connection stopped while we ran it again to be sure. So we claim nothing yet.'], ['loop', "We can't say. A release was too slow the second time."]]) {
      const { context, page } = await setup((n, time) => time > 1 && n === 4 ? second : n >= 2)
      await press(page, 'm.v')
      assert.equal(await text(page, '#lifeSay'), said)
      assert.doesNotMatch(await text(page, '#lifeBody'), /checked in|lived/)
      await noCopy(page, '#lifeBody')
      await context.close()
    }
  })

  await check('update: stopped or too slow in the second run', async () => {
    const press = async page => {
      await page.click('nav a[data-see="update"]')
      await page.fill('#updatePkg', 'jar')
      await page.fill('#updateFrom', '1.0.0')
      await page.fill('#updateLines textarea', 'm.v')
      await page.click('#updateGo')
    }
    const slow = await setup((n, time) => time > 1 && n === 7 ? 'loop' : n < 2, 8)
    await press(slow.page)
    await settled(slow.page, '#updateGo')
    assert.equal(await text(slow.page, '#updateSay'), "We can't say. A release was too slow the second time.")
    assert.equal(await slow.page.locator('#updateBody strong').count(), 0)
    await noCopy(slow.page, '#updateBody')
    await slow.context.close()

    const held = await setup((n, time) => time > 1 && n === 7 ? 'hang' : n < 2, 8)
    await press(held.page)
    for (let i = 0; i < 100 && held.times['1.0.7'] !== 2; i++) await held.page.waitForTimeout(100)
    await held.page.waitForTimeout(500)
    await held.page.click('#updateGo')
    await settled(held.page, '#updateGo')
    assert.equal(await text(held.page, '#updateSay'), 'Stopped while we ran it again to be sure. So we claim nothing yet.')
    await held.context.close()
  })

  await check('a release gone or jsDelivr busy only in the second run', async () => {
    const expected = [
      ['missing', "We can't say. A release could not run the second time."],
      ['busy', 'jsDelivr asked us to slow down while we ran it again to be sure. So we claim nothing yet.']
    ]
    for (const [second, said] of expected) {
      const { context, page } = await setup((n, time) => time > 1 && n === 4 ? second : n >= 2)
      await press(page, 'm.v')
      assert.equal(await text(page, '#lifeSay'), said)
      await noCopy(page, '#lifeBody')
      await context.close()
    }
  })

  await check('update: the chosen releases run 5 times more and stop at the first difference', async () => {
    const press = async page => {
      await page.click('nav a[data-see="update"]')
      await page.fill('#updatePkg', 'jar')
      await page.fill('#updateFrom', '1.0.0')
      await page.fill('#updateLines textarea', 'm.v')
      await page.click('#updateGo')
      await settled(page, '#updateGo')
      return text(page, '#updateSay')
    }
    const same = await setup(n => n < 2, 8)
    assert.equal(await press(same.page), 'This update breaks your line.')
    assert.deepEqual(['1.0.0', '1.0.2', '1.0.7'].map(v => same.times[v]), [6, 6, 6])
    await same.context.close()

    // Only the fourth time more differs.
    const late = await setup((n, time) => n === 2 && time === 5 ? true : n < 2, 8)
    assert.equal(await press(late.page), RANDOM)
    assert.equal(late.times['1.0.0'], 5, 'no round after the difference')
    await late.context.close()
  })

  await check('a value we cannot see into is not called the same', async () => {
    const { context, page } = await setup(n => n)
    await page.check('input[value="changes"]')
    await page.fill('#lifePkg', 'jar')
    await page.fill('#lifeCode', 'new (class Box { #v = m.v })()')
    await page.click('#lifeGo')
    await settled(page)
    assert.equal(await text(page, '#lifeSay'), "We can't say. We can't see inside this value.")
    assert.match(await text(page, '#lifeBody .notes'), /Print the part you want to compare\./)
    assert.deepEqual(await page.locator('#lifeBody .jars .letter .letter').allTextContents(), [])
    assert.equal(await page.locator('#changeKey').isVisible(), false)
    await context.close()
  })
}
