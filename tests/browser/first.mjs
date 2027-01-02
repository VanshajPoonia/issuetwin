// What somebody sees the first time: what to press, where the answer is and what is missing.
import assert from 'node:assert/strict'
import { HOME, fake, meta, open, settled, text, byHand } from './fake.mjs'

const SIZES = { wide: { viewport: { width: 1280, height: 720 } }, phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } }
const list = n => Array.from({ length: n }, (_, i) => `4.0.${i}`)
const EMPTY = 'Fill in the package and the line first.', NO_CODE = 'Paste your code first.', NO_NAME = 'Type the name of the package. We found no import in your code.'

export default async function ({ browser, check }) {
  async function setup(options = {}, count = 56) {
    const context = await browser.newContext(options)
    // Records how each scroll was asked for.
    await context.addInitScript(() => {
      const scroll = Element.prototype.scrollIntoView
      window.scrolls = []
      Element.prototype.scrollIntoView = function (how) { window.scrolls.push(how.behavior); scroll.call(this, how) }
    })
    const net = await fake(context, { packages: { jar: meta(list(count)) }, release: async (pkg, v) => {
      await new Promise(done => setTimeout(done, 200))
      return `export default () => ${Number(v.split('.')[2]) < 9}`
    } })
    return { context, net, ...await open(context) }
  }
  // Presses the button where it is. A locator click could scroll the page by itself first.
  async function press(page, size) {
    await page.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0) })
    // On a wide screen the button is below the fold, so scroll just far enough to reach it.
    await page.locator('#lifeGo').evaluate(button => scrollTo(0, Math.max(button.getBoundingClientRect().bottom + 8 - innerHeight, 0)))
    const box = await page.locator('#lifeGo').boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2
    await (size === 'phone' ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))
  }
  // Where the headline is, against the top of the screen and the bar that sticks over the bottom.
  const headline = (page, part) => page.evaluate(part => {
    const say = document.querySelector(`#${part}Say`).getBoundingClientRect(), bar = document.querySelector(`#${part} .bar`)
    const floor = innerHeight - (getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight : 0)
    return { inView: say.top >= 0 && say.bottom <= floor, top: Math.round(say.top), focus: document.activeElement.id }
  }, part)

  await check('the button waits for the code of the page, so no press is lost', async () => {
    const context = await browser.newContext()
    await fake(context, { packages: { jar: meta(list(3)) }, release: async () => 'export default () => true' })
    let go
    const held = new Promise(done => { go = done })
    await context.route('**/js/ui.js', async route => { await held; await route.continue() })
    const page = await context.newPage(), address = `${HOME}#see=life&way=true&pkg=jar&major=4&want=true&code=m()`
    await page.goto(address, { waitUntil: 'commit' })
    for (const at of ['#lifeGo', '#updateGo', '#projectGo']) await page.locator(`${at}:disabled`).waitFor({ state: 'attached' })
    await page.locator('#lifeGo').click({ force: true })
    await page.locator('#lifePkg').press('Enter')
    assert.equal(page.url(), address)
    go()
    await page.click('#lifeGo')
    await page.waitForFunction(() => document.querySelector('#lifeSay')?.textContent)
    for (const at of ['#lifeGo', '#updateGo', '#projectGo']) assert.equal(await page.locator(at).isDisabled(), false, at)
    await context.close()
  })

  await check('everything that counts is on the first screen', async () => {
    for (const options of Object.values(SIZES)) {
      const { context, page } = await setup(options)
      const low = async at => { const box = await page.locator(at).boundingBox(); return box.y + box.height }
      for (const at of ['#lifeCode', '#lifePkg', '#lifeGo']) assert.ok(await low(at) <= options.viewport.height, at)
      const gap = (await page.locator('#lifeTry').boundingBox()).y - await low(options.isMobile ? '#lifeForm' : '#lifeGo')
      assert.ok(gap > 0 && gap < 60, `the examples stand ${gap} px under the sheet`)
      await context.close()
    }
  })

  await check('the update example fills the form and does not run', async () => {
    const { context, page, net } = await setup()
    await byHand(page)
    assert.deepEqual(await page.locator('#update .examples > *').allTextContents(), ['Try a real one', 'lodash: a dot in a name'])
    await page.click('#update .examples button')
    assert.deepEqual([await page.inputValue('#updatePkg'), await page.inputValue('#updateFrom'), await page.inputValue('#updateTo')], ['lodash', '4.16.6', '4.17.0'])
    assert.equal(await page.inputValue('#updateLines textarea'), "m.pick({ 'a.b': 1, a: { b: 2 } }, 'a.b')['a.b'] === 1")
    assert.equal(await page.locator('#updateLines textarea').getAttribute('aria-describedby'), 'updateLineHelp')
    assert.equal(await text(page, '#updateLineHelp'), "Call the package m. For example m('1h') === 3600000")
    assert.deepEqual(net.outside(), [])
    await context.close()
  })

  for (const [size, options] of Object.entries(SIZES)) {
    await check(`${size}: the headline is brought into view at the start and the end`, async () => {
      const { context, page } = await setup(options)
      // npm takes a moment, as it does for real. The first scroll ends before the jars are drawn.
      await page.route('https://registry.npmjs.org/**', async route => {
        await new Promise(done => setTimeout(done, 1000))
        await route.fallback()
      })
      await page.fill('#lifePkg', 'jar')
      await page.fill('#lifeCode', 'm()')
      await press(page, size)
      await page.waitForSelector('#lifeBody progress')
      await page.waitForTimeout(600)
      const start = await headline(page, 'life')
      // On a wide screen the result is beside the form, so the page may be too short to bring it to the very top.
      assert.ok(start.inView && (size === 'wide' || start.top < 40), `at the start the headline is at ${start.top}`)
      // Somebody scrolls away while it runs.
      await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
      assert.equal(await text(page, '#lifeGo'), 'Stop', 'still running')
      await settled(page)
      await page.waitForTimeout(800)
      const end = await headline(page, 'life')
      assert.ok(end.inView && end.top < 40, `at the end the headline is at ${end.top}`)
      assert.equal(end.focus, 'lifeGo')
      const asked = await page.evaluate(() => window.scrolls)
      assert.ok(asked.length && asked.every(how => how === 'smooth'), JSON.stringify(asked))
      await context.close()
      return `headline at ${end.top}`
    })
  }

  await check('a headline at the bottom edge scrolls up when its jars are below', async () => {
    const { context, page } = await setup({ viewport: { width: 1280, height: 900 } })
    await page.fill('#lifePkg', 'jar')
    await page.fill('#lifeCode', 'm()')
    await press(page, 'wide')
    await settled(page)
    await page.waitForTimeout(800)
    const jar = await page.locator('#lifeBody .jars li').first().boundingBox(), end = await headline(page, 'life')
    assert.ok(end.inView && jar.y + jar.height <= 900, `headline at ${end.top}, first jars end at ${Math.round(jar.y + jar.height)}`)
    await context.close()
    return `headline at ${end.top}`
  })

  await check('with reduced motion the scroll is not smooth', async () => {
    const { context, page } = await setup({ ...SIZES.phone, reducedMotion: 'reduce' }, 6)
    await page.fill('#lifePkg', 'jar')
    await page.fill('#lifeCode', 'm()')
    await press(page, 'phone')
    await settled(page)
    const asked = await page.evaluate(() => window.scrolls)
    assert.ok(asked.length && asked.every(how => how === 'instant'), JSON.stringify(asked))
    await context.close()
  })

  await check('an empty press says what is missing and goes there', async () => {
    const { context, page } = await setup()
    const focused = () => page.evaluate(() => document.activeElement.id)
    await page.click('#lifeGo')
    assert.deepEqual([await text(page, '#life .bar [role="alert"]'), await focused()], [NO_CODE, 'lifeCode'])
    await page.keyboard.type('m()')
    assert.equal(await text(page, '#life .bar [role="alert"]'), '', 'typing takes it away')
    await page.click('#lifeGo')
    assert.deepEqual([await text(page, '#life .bar [role="alert"]'), await focused()], [NO_NAME, 'lifePkg'])
    await byHand(page)
    await page.click('#updateGo')
    assert.deepEqual([await text(page, '#update .bar [role="alert"]'), await focused()], [EMPTY, 'updatePkg'])
    await page.fill('#updatePkg', 'jar')
    await page.fill('#updateLines textarea', 'm()')
    await page.click('#updateGo')
    assert.deepEqual([await text(page, '#update .bar [role="alert"]'), await focused()], ['Fill in the version you have first.', 'updateFrom'])
    await context.close()
  })

  await check('nothing newer than what you have', async () => {
    const context = await browser.newContext()
    await fake(context, { packages: { jar: meta(['1.0.0', '2.0.0', '1.5.0']), old: meta(['2.0.0', '1.5.0']) }, release: () => 'export default 1' })
    const { page } = await open(context)
    await byHand(page)
    const press = async (pkg, from, to = '') => {
      await page.fill('#updatePkg', pkg)
      await page.fill('#updateFrom', from)
      await page.fill('#updateTo', to)
      await page.fill('#updateLines textarea', 'm !== 2')
      await page.click('#updateGo')
      await settled(page, '#updateGo')
      return text(page, '#updateSay')
    }
    assert.equal(await press('jar', '2.0.0'), 'You already have the newest one.')
    assert.equal(await press('jar', '2.0.0', '1.0.0'), 'The new version must be higher than yours.')
    // The tag npm calls latest is older than the highest release here.
    assert.equal(await press('old', '2.0.0'), 'You already have the newest one.')
    assert.match(await press('jar', '1.5.0'), /^Your line stays true/)
    await context.close()
  })
}
