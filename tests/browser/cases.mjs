// The five edge cases against a fake npm and a fake jsDelivr.
import assert from 'node:assert/strict'
import { fake, meta, open, run, settled, text, frames } from './fake.mjs'

const list = (n, major = 1) => Array.from({ length: n }, (_, i) => `${major}.0.${i}`)
const gives = value => `export default () => ${value}`
const n = v => Number(v.split('.')[2])
// bug from 1.0.3 to 1.0.49
const bugged = v => gives(!(n(v) >= 3 && n(v) < 50))

export default async function ({ browser, check }) {
  async function setup(packages, release, options) {
    const context = await browser.newContext(options)
    const net = await fake(context, { packages, release })
    return { context, net, ...await open(context) }
  }

  await check('a stopped run leaves nothing in the next one', async () => {
    // The slow package answers only after Stop, however busy the machine is.
    let answer
    const late = new Promise(done => { answer = done })
    const { context, page, errors } = await setup({ slow: meta(list(10)), quick: meta(list(4, 2)) },
      async pkg => { if (pkg === 'slow') await late; return gives(true) })
    await run(page, { pkg: 'slow', code: 'm()' })
    await page.waitForTimeout(600)
    await page.click('#lifeGo')
    await settled(page)
    assert.match(await text(page, '#lifeSay'), /^Stopped after 0 of 10 releases\./)
    assert.equal(await frames(page), 0)
    answer()
    await run(page, { pkg: 'quick', code: 'm()' })
    await settled(page)
    await page.waitForTimeout(1500)
    assert.equal(await text(page, '#lifeSay'), 'Healthy in every 2.x release.')
    assert.deepEqual(await page.locator('#lifeBody .jars li span[aria-hidden]:not(.letter)').allTextContents(), list(4, 2))
    assert.deepEqual(errors, [])
    await context.close()
  })

  await check('a double click starts one run', async () => {
    const { context, page, net } = await setup({ jar: meta(list(5)) }, async () => { await new Promise(done => setTimeout(done, 700)); return gives(true) })
    await page.fill('#lifePkg', 'jar')
    await page.fill('#lifeLine', 'm()')
    await page.dblclick('#lifeGo')
    await page.waitForTimeout(500)
    assert.deepEqual([await frames(page), await text(page, '#lifeGo')], [1, 'Stop'])
    await settled(page)
    assert.equal(net.releases().length, 6, 'five releases and the newest once more')
    assert.equal(await text(page, '#lifeSay'), 'Healthy in every 1.x release.')
    await context.close()
  })

  await check('one press starts 8 workers, 3 on a phone', async () => {
    const asked = []
    for (const options of [{}, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]) {
      let open8 = 0, release
      const gate = new Promise(done => { release = done })
      const { context, page } = await setup({ jar: meta(list(20)) }, async () => { open8++; await gate; return gives(true) }, options)
      await run(page, { pkg: 'jar', code: 'm()' })
      const until = Date.now() + 20000
      while (open8 < (options.isMobile ? 3 : 8) && Date.now() < until) await page.waitForTimeout(50)
      await page.waitForTimeout(1200) // One too many would come now.
      asked.push(open8)
      release()
      await settled(page)
      await context.close()
    }
    assert.deepEqual(asked, [8, 3])
    return asked.join(' and ')
  })

  await check('429 for release 5 retries once, then pauses and keeps the rows', async () => {
    let down = true
    const { context, page, net } = await setup({ jar: meta(list(12)) }, (pkg, v) => down && v === '1.0.4' ? { status: 429, body: '' } : gives(true))
    await run(page, { pkg: 'jar', code: 'm()' })
    await settled(page)
    const head = await text(page, '#lifeSay')
    assert.match(head, /^jsDelivr asks us to slow down\. We stopped after (\d+) of 12 releases\.$/)
    assert.equal(net.releases().filter(u => u.includes('@1.0.4/')).length, 4, 'import and probe, twice')
    assert.ok(await page.locator('#lifeBody li.ok').count() >= 7)
    assert.equal(await text(page, '#lifeGo'), 'Run the rest')
    assert.equal(await frames(page), 0)
    down = false
    await page.click('#lifeGo')
    await settled(page)
    assert.equal(await text(page, '#lifeSay'), 'Healthy in every 1.x release.')
    await context.close()
    return head
  })

  await check('404 for one release leaves only that jar dashed', async () => {
    const { context, page } = await setup({ jar: meta(list(6)) }, (pkg, v) => v === '1.0.2' ? { status: 404, body: '' } : gives(true))
    await run(page, { pkg: 'jar', code: 'm()' })
    await settled(page)
    assert.deepEqual(await page.locator('#lifeBody li.none .sr').allTextContents(), ['1.0.2, could not run'])
    assert.equal(await text(page, '#lifeSay'), 'Healthy in all 5 releases that could run.')
    await context.close()
  })

  await check('npm 404 keeps the form and the button works again', async () => {
    const { context, page } = await setup({ jar: meta(list(3)) }, () => gives(true))
    await run(page, { pkg: 'nope', code: 'm()' })
    await settled(page)
    assert.equal(await text(page, '#lifeSay'), 'npm does not know “nope”.')
    assert.deepEqual([await page.inputValue('#lifePkg'), await page.inputValue('#lifeLine'), await text(page, '#lifeGo')], ['nope', 'm()', 'Run it'])
    await run(page, { pkg: 'jar', code: 'm()' })
    await settled(page)
    assert.equal(await text(page, '#lifeSay'), 'Healthy in every 1.x release.')
    await context.close()
  })

  await check('an endless loop ends after 2 seconds and the others still run', async () => {
    const { context, page } = await setup({ jar: meta(list(12)) }, (pkg, v) => n(v) >= 3 ? 'export default () => { while (true) {} }' : gives(true))
    const started = Date.now()
    await run(page, { pkg: 'jar', code: 'm()' })
    await settled(page)
    const seconds = (Date.now() - started) / 1000
    // One after the other the 9 loops would take 18 seconds.
    assert.ok(seconds > 2 && seconds < 18, `took ${seconds}`)
    assert.equal(await page.locator('#lifeBody li.ok').count(), 3)
    assert.match(await page.locator('#lifeBody details').textContent(), /^9 could not runnot finished in 2 seconds: /)
    await context.close()
    return `${seconds.toFixed(1)} s`
  })

  await check('1b: a letter for each answer, and a note when the answer changes by itself', async () => {
    const { context, page, net } = await setup({ jar: meta(list(4)) }, (pkg, v) => gives(n(v) === 2 ? "'two'" : "'same'"))
    await page.check('input[value="changes"]')
    const press = async code => {
      await page.fill('#lifeCode', code)
      await page.click('#lifeGo')
      await settled(page)
      return (await page.locator('#lifeBody .notes li').allTextContents()).join(' ')
    }
    await page.fill('#lifePkg', 'jar')
    assert.equal(await press('m()'), '')
    assert.equal(await text(page, '#lifeSay'), 'The answer changed 2 times.')
    assert.deepEqual(await page.locator('#lifeBody .jars .letter .letter').allTextContents(), ['A', 'A', 'B', 'A'])
    assert.equal(net.releases().length, 7, 'four releases, then both sides of each change once more')
    assert.match(await press('m() + Math.random()'), /^This code gives a different answer each time\./)
    await context.close()
  })

  await check('update: ends first, the middle only for a line that changed', async () => {
    const { context, page, net } = await setup({ jar: meta(list(8)) }, (pkg, v) => `export default () => ${n(v)}`)
    await page.click('nav a[data-see="update"]')
    await page.fill('#updatePkg', 'jar')
    await page.fill('#updateFrom', '1.0.1')
    await page.fill('#updateLines textarea', 'm() < 5')
    await page.click('#updateAdd')
    await page.fill('#updateLines textarea >> nth=1', 'm() > 0')
    await page.click('#updateGo')
    await settled(page, '#updateGo')
    assert.equal(await text(page, '#updateSay'), 'This update breaks 1 of your 2 lines.')
    assert.deepEqual(await page.locator('#updateBody strong').allTextContents(), ['Breaks in 1.0.5.', 'Still true.'])
    const asked = net.releases().map(u => /@1\.0\.(\d)/.exec(u)[1])
    const batch = (a, b) => asked.slice(a, b).sort().join('')
    assert.deepEqual([batch(0, 2), batch(2, 4), batch(4, 9)], ['17', '17', '23456'], 'two ends for each line, then the middle of the first')
    assert.deepEqual([batch(9, 12), batch(12, 14), asked.length], ['157', '17', 9 + 25], 'the ends and the breaking release, five times more')
    for (const [have, want, said] of [['9.9.9', '', 'npm has no 9.9.9 of this package.'], ['1.0.5', '1.0.2', 'The new version must be higher than yours.']]) {
      await page.fill('#updateFrom', have)
      await page.fill('#updateTo', want)
      await page.click('#updateGo')
      await settled(page, '#updateGo')
      assert.equal(await text(page, '#updateSay'), said)
    }
    for (let i = 0; i < 3; i++) await page.click('#updateAdd')
    assert.equal(await page.locator('#updateLines textarea').count(), 5)
    assert.ok(await page.locator('#updateAdd').isHidden())
    await context.close()
  })

  await check('typo, another package, a release taken off npm and no box', async () => {
    const jar = meta(list(4))
    delete jar.versions['1.0.1']
    const { context, page, net } = await setup({ jar }, () => gives(true))
    const press = async code => {
      await run(page, { pkg: 'jar', code })
      await settled(page)
      return text(page, '#lifeSay')
    }
    assert.match(await press('m( ==='), /^Your code has a typo: .+\. We can run plain JavaScript only\.$/)
    assert.equal(net.releases().length, 0)
    assert.equal(await press("require('assert')"), 'This code also needs assert. We can run one package at a time.')
    assert.equal(await press("require('jar/fp')"), 'jar/fp is an extra part of the package. We can only run the package itself.')
    assert.equal(await press('m()'), 'Healthy in all 3 releases that could run.')
    assert.match(await page.locator('#lifeBody details').textContent(), /taken off npm: 1\.0\.1$/)
    await context.route('**/js/box.js', route => route.abort())
    assert.equal(await press('m()'), "The closed box did not open, so nothing was run. Try again.")
    assert.equal(await frames(page), 0)
    await context.close()
  })

  await check('a box that needs 6 seconds to open still runs', async () => {
    const { context, page } = await setup({ jar: meta(list(3)) }, () => gives(true))
    await context.route('**/js/box.js', async route => { await new Promise(done => setTimeout(done, 6000)); await route.fallback() })
    await run(page, { pkg: 'jar', code: 'm()' })
    await settled(page)
    assert.equal(await page.locator('#lifeBody li.ok').count(), 3)
    await context.close()
  })

  await check('no frame stays after done, stop, pause or leaving', async () => {
    let mode = 'ok'
    const { context, page } = await setup({ jar: meta(list(3)) }, async () => {
      if (mode === 'slow') await new Promise(done => setTimeout(done, 1500))
      return mode === 'down' ? { status: 503, body: '' } : gives(true)
    })
    const counts = []
    await run(page, { pkg: 'jar', code: 'm()' })
    await settled(page)
    counts.push(await frames(page))
    mode = 'slow'
    await page.click('#lifeGo')
    await page.waitForTimeout(600)
    assert.equal(await frames(page), 1)
    await page.click('#lifeGo')
    counts.push(await frames(page))
    mode = 'down'
    await run(page, { pkg: 'jar', code: 'm()' })
    await settled(page)
    counts.push(await frames(page))
    mode = 'slow'
    await run(page, { pkg: 'jar', code: 'm() === true' })
    await page.waitForTimeout(600)
    assert.equal(await frames(page), 1)
    await page.click('nav a[data-see="update"]')
    await page.waitForSelector('#update h1', { state: 'visible' })
    counts.push(await frames(page))
    assert.deepEqual(counts, [0, 0, 0, 0])
    await context.close()
  })

  await check('the network ends after 31 of 56 and Run the rest finishes the story', async () => {
    let left = 31
    const packages = { jar: meta(list(56)) }
    const whole = await setup(packages, (pkg, v) => bugged(v))
    await run(whole.page, { pkg: 'jar', code: 'm()' })
    await settled(whole.page)
    const story = async page => [await text(page, '#lifeSay'), (await page.locator('#lifeBody > p').allTextContents()).join(' ').replace(/in [\d.]+ seconds/, 'in N seconds'), await page.locator('#lifeBody li.bug').count()]
    const full = await story(whole.page)
    await whole.context.close()

    const { context, page, net } = await setup(packages, (pkg, v) => left-- > 0 ? bugged(v) : null)
    await run(page, { pkg: 'jar', code: 'm()' })
    await settled(page)
    const head = await text(page, '#lifeSay')
    assert.equal(head, 'The connection stopped after 31 of 56 releases. What you see is only that part.')
    assert.doesNotMatch(await text(page, '#lifeBody'), /Still alive|Born in|Gone in/)
    assert.equal(await text(page, '#lifeGo'), 'Run the rest')
    left = Infinity
    const before = net.releases().length
    await page.click('#lifeGo')
    await settled(page)
    const again = net.releases().slice(before)
    assert.equal(new Set(again.slice(0, 25)).size, 25)
    assert.equal(again.length, 25 + 5, 'the rest, then the newest and both sides of two changes once more')
    assert.deepEqual(await story(page), full)
    await context.close()
    return full[0]
  })
}
