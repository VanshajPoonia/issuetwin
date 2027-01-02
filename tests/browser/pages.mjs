// The pages of known bugs: no script, nothing from outside, fit for a phone and a wide screen. Screenshots go to shots/.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { HOME, open, text } from './fake.mjs'
import { contrast, small } from './ui.mjs'
import { pages } from '../../tools/pages.mjs'
import { PROJECT } from '../../js/words.js'

const read = name => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8')
const checked = JSON.parse(read('bugs/checked.json'))
const RUNNABLE = checked.filter(b => !b.offNpm)
const SIZES = { wide: { viewport: { width: 1280, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } }
const month = i => new Date(Date.UTC(2015, i, 15)).toISOString()

// 20 bugs, one of them with 130 releases in a scoped package with a long name.
const MANY = Array.from({ length: 20 }, (_, i) => {
  const states = i ? `o${'b'.repeat(i)}o` : `${'o'.repeat(20)}${'b'.repeat(90)}${'o'.repeat(20)}`
  const releases = Object.fromEntries([...states].map((s, at) => [`1.${at}.0`, s === 'b' ? 'bug' : 'ok']))
  const dates = Object.fromEntries([...states].map((s, at) => [`1.${at}.0`, month(at)]))
  return { id: `made-${i}`, pkg: i ? `pkg-${i}` : '@a-rather-long-scope/and-a-long-package-name', title: `A made up bug number ${i} with a title that takes two lines`, want: 'true', line: "m.someLongFunctionName({ 'a.b': 1, a: { b: 2 } }, 'a.b')['a.b'] === 1", source: 'https://example.org/', reportFixed: {}, checkedOn: '2027-01-02', releases, dates }
})

export default async function ({ browser, check }) {
  mkdirSync('shots', { recursive: true })

  // Without JavaScript, and with everything outside our own address refused and counted.
  async function visit(path, size, made) {
    const context = await browser.newContext({ ...SIZES[size], javaScriptEnabled: false })
    const outside = []
    await context.route('**/*', route => {
      const url = route.request().url()
      if (!url.startsWith(HOME)) { outside.push(url); return route.abort() }
      const body = made?.get(`${url.slice(HOME.length).split('#')[0]}index.html`)
      return body ? route.fulfill({ contentType: 'text/html; charset=utf-8', body }) : route.continue()
    })
    const { page, errors } = await open(context, path)
    return { context, page, errors, outside }
  }

  async function fits(page, name) {
    await page.evaluate(() => document.fonts.ready)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} is too wide`)
    // The parts on top stand below each other and never on each other.
    const tops = await page.evaluate(() => [...document.querySelectorAll('#bug > .pkg, #bug > h1, #bug > .lead, #bug > .story')].map(part => part.getBoundingClientRect()).map(({ top, bottom }) => [Math.round(top), Math.round(bottom)]))
    for (const [i, [top]] of tops.entries()) assert.ok(!i || top >= tops[i - 1][1] - 2, `${name}: part ${i + 1} covers the one above it`)
    assert.deepEqual(await small(page), [], name)
    const [ratio, where] = await contrast(page)
    assert.ok(ratio >= 4.5, `${name} contrast ${ratio} at ${where}`)
  }

  const shot = async (page, name) => {
    await page.screenshot({ path: `shots/pages-${name}-screen.png` })
    await page.screenshot({ path: `shots/pages-${name}.png`, fullPage: true })
  }

  const paths = ['bugs/', ...checked.map(b => `bugs/${b.id}/`)]
  for (const size of Object.keys(SIZES)) {
    await check(`${size}: every page works without script and loads nothing from outside`, async () => {
      const said = []
      for (const path of paths) {
        const { context, page, errors, outside } = await visit(path, size)
        await fits(page, path)
        assert.ok(await page.evaluate(() => [...document.images].every(i => i.complete && i.naturalWidth)), `${path}: a picture did not load`)
        assert.ok(await page.evaluate(() => document.fonts.check('600 17px Onest')), `${path}: no font`)
        await shot(page, `${size}-${path.split('/')[1] || 'list'}`)
        assert.deepEqual([errors, outside], [[], []], path)
        said.push(`${path} "${await text(page, path === 'bugs/' ? 'h1' : '.say')}"`)
        await context.close()
      }
      return said.join('; ')
    })

    await check(`${size}: 20 rows and 130 releases fit`, async () => {
      const made = pages(MANY, read('index.html'))
      for (const [path, name] of [['bugs/', 'many'], ['bugs/made-0/', 'long']]) {
        const { context, page, errors } = await visit(path, size, made)
        await fits(page, name)
        await shot(page, `${size}-${name}`)
        if (name === 'many') assert.equal(await page.locator('.list > li').count(), 20)
        else {
          const jars = () => page.locator('.shelf .jars li:not(.fold):visible').count()
          assert.equal(await jars(), 18)
          await page.locator('.fold summary').nth(1).focus()
          await page.keyboard.press('Enter')
          assert.equal(await jars(), 102)
          // The opened jars take the whole row and stand next to each other.
          const [shelf, opened, tops] = await page.evaluate(() => {
            const fold = document.querySelector('.fold details[open]').parentElement
            return [document.querySelector('.shelf .jars').offsetWidth, fold.offsetWidth, new Set([...fold.querySelectorAll('li')].slice(0, 4).map(li => li.offsetTop)).size]
          })
          assert.deepEqual([opened, tops], [shelf, 1])
          await fits(page, 'long, opened')
          await shot(page, `${size}-long-open`)
        }
        assert.deepEqual(errors, [])
        await context.close()
      }
    })
  }

  await check('the three menu entries stand on one line on a phone', async () => {
    const context = await browser.newContext()
    const { page } = await open(context)
    for (const width of [390, 360, 320]) {
      for (const path of ['', 'bugs/']) {
        await page.setViewportSize({ width, height: 800 })
        await page.goto(HOME + path)
        const tops = await page.locator('nav a').evaluateAll(links => links.map(a => Math.round(a.getBoundingClientRect().top)))
        assert.deepEqual([tops.length, new Set(tops).size], [3, 1], `${path || 'front'} at ${width}: ${tops}`)
      }
    }
    await context.close()
  })

  await check('the front page reaches the list and counts what is in the file', async () => {
    const context = await browser.newContext()
    const { page, errors } = await open(context, '#see=project')
    await page.waitForSelector('#projectSample li')
    assert.equal(await text(page, '#projectList'), PROJECT.holds(checked))
    await page.click('nav a[href="bugs/"]')
    assert.equal(page.url(), `${HOME}bugs/`)
    assert.equal(await page.locator('.list > li').count(), checked.length)
    // A press anywhere on a row opens its bug.
    await page.locator('.list > li').first().click({ position: { x: 5, y: 5 } })
    assert.match(page.url(), /\/bugs\/[a-z0-9-]+\/$/)
    assert.deepEqual(errors, [])
    await context.close()
  })

  await check('Run it yourself fills our page with the line and runs nothing', async () => {
    for (const bug of RUNNABLE) {
      const context = await browser.newContext()
      const outside = []
      await context.route('**/*', route => route.request().url().startsWith(HOME) ? route.continue() : (outside.push(route.request().url()), route.abort()))
      const { page, errors } = await open(context, `bugs/${bug.id}/`)
      await page.click('a.go')
      await page.waitForFunction(() => document.querySelector('#lifeCode')?.value)
      assert.deepEqual([await page.inputValue('#lifePkg'), await page.inputValue('#lifeCode')], [bug.pkg, bug.line])
      assert.equal(await page.locator('iframe').count(), 0)
      assert.deepEqual([errors, outside], [[], []])
      await context.close()
    }
  })

  await check('the main button is on the first screen of a phone, by keyboard too', async () => {
    for (const bug of RUNNABLE) {
      const { context, page } = await visit(`bugs/${bug.id}/`, 'phone')
      const box = await page.locator('a.go').boundingBox()
      assert.ok(box.y + box.height <= 844, `${bug.id}: button ends at ${Math.round(box.y + box.height)}`)
      for (let i = 0; i < 12 && await page.evaluate(() => !document.activeElement.matches('a.go')); i++) await page.keyboard.press('Tab')
      assert.deepEqual(await page.evaluate(() => [document.activeElement.textContent, getComputedStyle(document.activeElement).outlineStyle]), ['Run it yourself', 'solid'], bug.id)
      await context.close()
    }
  })

  await check('the host rules keep the pages out of frames and answer what is not there', async () => {
    const got = path => fetch(HOME + path, { redirect: 'manual' })
    for (const path of paths) assert.equal((await got(path)).headers.get('content-security-policy'), "frame-ancestors 'none'", path)
    assert.deepEqual([(await got('bugs')).headers.get('location'), (await got(`bugs/${checked[0].id}`)).headers.get('location')], ['/bugs/', `/bugs/${checked[0].id}/`])
    assert.match((await got('sitemap.xml')).headers.get('content-type'), /xml/)
    assert.match(await (await got('robots.txt')).text(), /^User-agent: \*/)
    const gone = await got('bugs/removed-bug/')
    assert.deepEqual([gone.status, /This jar is empty/.test(await gone.text())], [404, true])
  })
}
