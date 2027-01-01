// The way in and the way out of part 1: paste anything, say which answer is the bug, then one next step.
import assert from 'node:assert/strict'
import { alone, fake, meta, open, settled, text, HOME } from './fake.mjs'

const T = '```', n = v => Number(v.split('.')[2])
const list = (major, count) => Array.from({ length: count }, (_, i) => `${major}.0.${i}`)
const REPO = { repository: { type: 'git', url: 'git+https://github.com/jar-org/jar.git' } }

export default async function ({ browser, check }) {
  async function setup(release, { versions = list(1, 6), extra = REPO, hash, ...options } = {}) {
    const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'], ...options })
    const net = await fake(context, { packages: { jar: meta(versions, extra) }, release })
    return { context, net, ...await open(context, hash) }
  }
  // A real paste event with its text, as a keyboard makes it.
  const paste = (page, what) => alone(async () => {
    await page.evaluate(t => navigator.clipboard.writeText(t), what)
    await page.focus('#lifeCode')
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.press('ControlOrMeta+V')
  })
  const copied = (page, name) => alone(async () => {
    await page.getByRole('button', { name }).click()
    await page.getByRole('button', { name: 'Copied', exact: true }).waitFor()
    return page.evaluate(() => navigator.clipboard.readText())
  })
  const go = async page => { await page.click('#lifeGo'); await settled(page); return text(page, '#lifeSay') }
  const next = page => text(page, '#lifeBody .next')

  await check('a snippet with a part of the package runs as it is', async () => {
    const { context, page, net, errors } = await setup((pkg, v, route, part) => {
      if (part) return n(v) < 2 ? { status: 404, body: '' } : `export default () => ${n(v)}`
      return 'export default f => f()'
    })
    await paste(page, "import jar from 'jar'\nimport lid from 'jar/plugin/lid'\n\njar(lid) < 4")
    assert.equal(await page.inputValue('#lifePkg'), 'jar')
    assert.equal(await go(page), 'Born in 1.0.4. Still alive.')
    assert.match(await page.locator('#lifeBody details', { hasText: 'could not run' }).textContent(), /it has no plugin\/lid: 1\.0\.0, 1\.0\.1/)
    assert.ok(net.outside().every(u => /^https:\/\/(registry\.npmjs\.org|cdn\.jsdelivr\.net)\//.test(u)))
    assert.deepEqual(errors, [])
    await context.close()
  })

  await check('a whole issue gives its code, the next piece and the text back', async () => {
    const { context, page, net } = await setup(() => 'export default 1')
    const issue = `It **broke**\n\n${T}sh\nnpm i jar\n${T}\n\n${T}js\nimport jar from 'jar'\njar\n${T}\n\n${T}js\njar + 1\n${T}\n<img src=x onerror=alert(1)>`
    await paste(page, issue)
    assert.equal(await page.inputValue('#lifeCode'), "import jar from 'jar'\njar")
    assert.match(await text(page, '#lifeTook'), /^We took piece 1 of 2 out of your text\./)
    await page.click('#lifeTook >> text=Take the next piece')
    assert.deepEqual([await page.inputValue('#lifeCode'), await page.inputValue('#lifePkg')], ['jar + 1', 'jar'])
    await page.click('#lifeTook >> text=Put my text back')
    assert.equal(await page.inputValue('#lifeCode'), issue)
    assert.deepEqual([net.releases(), await page.locator('main img[src="x"]').count()], [[], 0], 'nothing ran and nothing became a picture')
    await context.close()
  })

  await check('addresses and texts without code say what to do', async () => {
    const { context, page } = await setup(() => 'export default 1')
    for (const [what, said] of [
      ['https://example.org/x', 'That is an address and not code. Paste the code itself.'],
      [`hello\n${T}sh\nls\n${T}`, 'We found no code in this text. Paste the code itself.']
    ]) {
      await paste(page, what)
      assert.equal(await go(page), said, what)
    }
    await paste(page, 'https://www.npmjs.com/package/jar')
    assert.deepEqual([await page.inputValue('#lifePkg'), await page.inputValue('#lifeCode'), await text(page, '#lifeTook')], ['jar', '', 'Now paste code that uses jar.'])
    await context.close()
  })

  await check('the names people use work in every release', async () => {
    const { context, page } = await setup(() => 'export default { ok: () => true }')
    await page.route('https://registry.npmjs.org/lodash', route => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: meta(['4.0.0', '4.0.1']) }))
    await page.fill('#lifePkg', 'lodash')
    await page.fill('#lifeCode', '_.ok() === true')
    assert.equal(await go(page), 'Healthy in every 4.x release.')
    await context.close()
  })

  await check('code that prints nothing is never called the same', async () => {
    const { context, page } = await setup((pkg, v) => `export default () => ${n(v)}`)
    await paste(page, "import jar from 'jar'\nconst out = jar() < 3")
    assert.equal(await go(page), 'Your code printed nothing.')
    assert.equal(await page.getByRole('button', { name: 'Copy as a comment' }).count(), 0)
    assert.equal(await page.locator('.key:visible').count(), 0, 'no legend without a claim')
    await page.click('#lifeBody >> text=Print out at the end')
    await page.waitForFunction(() => document.querySelector('#lifeSay').textContent.startsWith('Born'))
    await context.close()
  })

  await check('the last value of code with await at the top is seen, and printing it always works', async () => {
    const { context, page } = await setup((pkg, v) => `export const f = async x => x + ${n(v) < 3 ? 1 : 2}`)
    for (const [code, said] of [
      ["import { f } from 'jar'\nawait f(1) === 2;", 'Born in 1.0.3. Still alive.'],
      ["import { f } from 'jar'\nconst r = await f(1)\nr", 'The answer changed once.'],
      ["import { f } from 'jar'\nfor (const x of [1, 2])\n  console.log(await f(x))", 'The answer changed once.'],
      ["import { f } from 'jar'\nconst go = async () => { const r = await f(1); return r }\nvoid go()", 'Your code printed nothing.'],
      ["import { f } from 'jar'\nconst r = await f(1)", 'Your code printed nothing.']
    ]) {
      await paste(page, code)
      assert.equal(await go(page), said, code)
    }
    await page.click('#lifeBody >> text=Print r at the end')
    await page.waitForFunction(() => document.querySelector('#lifeSay').textContent === 'The answer changed once.')
    const old = await open(context, `#see=life&way=true&pkg=jar&major=1&want=true&code=${encodeURIComponent('await m.f(1) === 2')}`)
    assert.equal(await go(old.page), 'Born in 1.0.3. Still alive.')
    await context.close()
  })

  await check('a name the package itself misses is not blamed on the code', async () => {
    const { context, page } = await setup(() => 'export default () => document.title')
    await paste(page, "import jar from 'jar'\njar()")
    assert.equal(await go(page), 'Your code stops with the same error in every release that could run.')
    assert.equal(await page.locator('#lifeBody >> text=Add import').count(), 0)
    await context.close()
  })

  await check('a result never stands beside other code', async () => {
    const { context, page, net } = await setup(async () => { await new Promise(done => setTimeout(done, 150)); return 'export default x => x' })
    await paste(page, `${T}js\nimport jar from 'jar'\njar('one')\n${T}\n${T}js\nimport jar from 'jar'\njar('two')\n${T}`)
    await page.click('#lifeGo')
    await page.waitForSelector('#lifeBody progress')
    await page.click('#lifeTook >> text=Take the next piece')
    await settled(page)
    assert.deepEqual([await page.inputValue('#lifeCode'), await text(page, '#lifeSay'), await text(page, '#lifeBody')], ["import jar from 'jar'\njar('two')", '', ''])
    assert.equal(await go(page), 'Same answer in every release that could run.')
    assert.equal(await text(page, '#lifeBody .answers pre'), "'two'")
    await page.focus('#lifeCode')
    await page.keyboard.press('End')
    await page.keyboard.type(' ')
    assert.deepEqual([await text(page, '#lifeSay'), await text(page, '#lifeBody')], ['', ''], 'typing takes the old result away')
    const asked = net.releases().length
    await page.waitForTimeout(400)
    assert.equal(net.releases().length, asked)
    await context.close()
  })

  await check('the newest release decides if updating is enough', async () => {
    const { context, page } = await setup((pkg, v) => `export default () => { if (${n(v)} === 5) throw Error('no'); return ${n(v)} < 2 || ${n(v)} > 2 }`)
    await paste(page, "import jar from 'jar'\njar()")
    await go(page)
    assert.match(await next(page), /^It is gone in 1\.0\.3\. Releases after 1\.0\.4 could not run, so we can't say for them\./)
    await context.close()
  })

  await check('a name without its import is one press away', async () => {
    const { context, page } = await setup((pkg, v) => `export const count = () => ${n(v)}`)
    await page.fill('#lifePkg', 'jar')
    await paste(page, 'count() < 9')
    assert.equal(await go(page), 'count is not defined.')
    await page.click("#lifeBody >> text=Add import { count } from 'jar'")
    await page.waitForFunction(() => document.querySelector('#lifeSay').textContent === 'Healthy in every 1.x release.')
    await context.close()
  })

  await check('one press says which answer is the bug, a second takes it back, and a link keeps it', async () => {
    const { context, page, net } = await setup((pkg, v) => `export default () => ${n(v) === 2 || n(v) === 3 ? "'wet'" : "'dry'"}`)
    await paste(page, "import jar from 'jar'\njar()")
    assert.equal(await go(page), 'The answer changed 2 times.')
    const asked = net.releases().length, wet = () => page.locator('#lifeBody .answers li', { hasText: 'wet' }).getByRole('button')
    await wet().click()
    assert.equal(await text(page, '#lifeSay'), 'Born in 1.0.2. Gone in 1.0.4.')
    assert.equal(await page.locator('#lifeBody li.bug').count(), 2)
    assert.equal(net.releases().length, asked, 'nothing runs a second time')
    assert.deepEqual([await wet().textContent(), await wet().getAttribute('aria-pressed')], ['Not the bug', 'true'])
    assert.ok(await page.evaluate(() => document.activeElement.dataset.answer), 'the focus stays on the press')
    assert.equal(await page.locator('.key:visible').count(), 1, 'one legend')
    assert.match(await next(page), /^It is gone since 1\.0\.4\. The newest 1\.x is 1\.0\.5 and it is healthy\./)
    const link = await copied(page, 'Copy the link')
    await wet().click()
    assert.equal(await text(page, '#lifeSay'), 'The answer changed 2 times.')
    const other = await open(context, link.slice(HOME.length)), before = net.releases().length
    await other.page.waitForTimeout(300)
    assert.equal(net.releases().length, before, 'a link never runs by itself')
    assert.equal(await go(other.page), 'Born in 1.0.2. Gone in 1.0.4.')
    await context.close()
  })

  await check('what false said by itself can be taken back', async () => {
    const { context, page } = await setup((pkg, v) => `export default () => ${n(v) < 3}`)
    await paste(page, "import jar from 'jar'\njar()")
    assert.equal(await go(page), 'Born in 1.0.3. Still alive.')
    const note = page.locator('#lifeBody .notes', { hasText: 'We count false as the bug.' })
    assert.equal(await note.count(), 1, 'the page says what it took for the bug')
    await page.click('#lifeBody summary >> text=See both answers')
    await page.getByRole('button', { name: 'Not the bug' }).click()
    assert.equal(await text(page, '#lifeSay'), 'The answer changed once.')
    await page.locator('#lifeBody .answers li', { hasText: 'true' }).getByRole('button', { name: 'This is the bug' }).click()
    assert.equal(await text(page, '#lifeSay'), 'First seen in 1.0.0. Gone in 1.0.3.')
    assert.equal(await note.count(), 0, 'a person said it, so the page does not')
    await page.getByRole('button', { name: 'Not the bug' }).click()
    assert.ok(await page.evaluate(() => document.activeElement.dataset.answer), 'the focus stays after taking it back')
    await context.close()
  })

  await check('a bug in the newest release opens a filled issue at the repo npm names', async () => {
    const { context, page } = await setup((pkg, v) => `export default () => ${n(v) < 3}`)
    await paste(page, "import jar from 'jar'\njar()")
    await go(page)
    const button = page.locator('#lifeBody a.go'), url = new URL(await button.getAttribute('href'))
    assert.deepEqual([await button.textContent(), await button.getAttribute('rel'), await button.getAttribute('target')], ['Open a new issue at jar-org/jar', 'noreferrer', '_blank'])
    assert.deepEqual([url.origin + url.pathname, url.searchParams.get('title'), [...url.searchParams.keys()].join()], ['https://github.com/jar-org/jar/issues/new', 'Works in 1.0.2, broken since 1.0.3', 'title,body'])
    assert.match(await next(page), /don't file it in public/)
    assert.match(url.searchParams.get('body'), /\*\*Born in 1\.0\.3\. Still alive\.\*\*[\s\S]*1\.0\.2 gives[\s\S]*true[\s\S]*1\.0\.3 gives[\s\S]*false/)
    await context.close()
  })

  await check('a bug that was always there can be marked and filed too', async () => {
    const { context, page } = await setup(() => 'export default () => false')
    await paste(page, "import jar from 'jar'\njar()")
    assert.equal(await go(page), 'Same answer in every release that could run.')
    assert.equal(await text(page, '#lifeBody .ask'), 'Is this answer the bug?')
    await page.getByRole('button', { name: 'This is the bug' }).click()
    assert.equal(await text(page, '#lifeSay'), 'First seen in 1.0.0. Still alive.')
    const url = new URL(await page.locator('#lifeBody a.go').getAttribute('href'))
    assert.equal(url.searchParams.get('title'), 'Broken in 1.0.0 and newer')
    await page.getByRole('button', { name: 'Not the bug' }).click()
    assert.equal(await text(page, '#lifeSay'), 'Same answer in every release that could run.')
    await context.close()
  })

  await check('no repo, another host or a bug that is gone never opens an issue', async () => {
    for (const extra of [{}, { repository: 'https://github.com.evil.example/a/b' }, { bugs: 'javascript:alert(1)//github.com/a/b' }]) {
      const { context, page } = await setup((pkg, v) => `export default () => ${n(v) < 3}`, { extra })
      await paste(page, "import jar from 'jar'\njar()")
      await go(page)
      assert.match(await next(page), /npm names no GitHub page for the bugs of this package\./)
      assert.equal(await page.locator('#lifeBody a').count(), 0)
      await context.close()
    }
    const { context, page } = await setup((pkg, v) => `export default () => ${n(v) > 3}`)
    await paste(page, "import jar from 'jar'\njar()")
    await go(page)
    assert.match(await next(page), /^It is gone since 1\.0\.4\./)
    assert.equal(await page.locator('#lifeBody a').count(), 0)
    await context.close()
  })

  await check('an older line leads to the newest one and a healthy one to the rest', async () => {
    const versions = [...list(1, 3), ...list(2, 2)]
    const { context, page } = await setup((pkg, v) => `export default () => ${v.startsWith('2') || n(v) === 0}`, { versions })
    await paste(page, "import jar from 'jar'\njar()")
    assert.equal(await go(page), 'Healthy in every 2.x release.')
    await page.click('#lifeBody >> text=Run it on all 5 releases')
    await page.waitForFunction(() => document.querySelector('#lifeBody .next')?.textContent.startsWith('2.x never had it.'))
    assert.equal(await text(page, '#lifeSay'), 'Alive in 1 of 2 major versions.')
    await page.selectOption('#lifeReleases', '1')
    await go(page)
    await page.click('#lifeBody >> text=Run it on 2.x too')
    await page.waitForFunction(() => document.querySelector('#lifeSay').textContent === 'Healthy in every 2.x release.')
    await context.close()
  })

  await check('a long row of equal jars folds and opens by keyboard', async () => {
    const { context, page } = await setup(() => 'export default () => true', { versions: list(1, 40), viewport: { width: 390, height: 844 } })
    await paste(page, "import jar from 'jar'\njar()")
    await go(page)
    assert.equal(await page.locator('#lifeBody .jars li').count(), 7)
    const more = page.getByRole('button', { name: 'Show 34 more jars, from 1.0.3 to 1.0.36' })
    await more.focus()
    await page.keyboard.press('Enter')
    assert.equal(await page.locator('#lifeBody .jars li').count(), 40)
    assert.equal(await page.evaluate(() => document.activeElement.title.split(',')[0]), '1.0.3')
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    await context.close()
  })

  await check('an example runs with one press, also while another run is on', async () => {
    const { context, page } = await setup(async () => { await new Promise(done => setTimeout(done, 300)); return 'export const pick = () => ({ "a.b": 1 })' })
    await page.route('https://registry.npmjs.org/lodash', route => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: meta(['4.0.0', '4.0.1']) }))
    await paste(page, "import jar from 'jar'\njar()")
    await page.click('#lifeGo')
    await page.waitForSelector('#lifeBody progress')
    await page.evaluate(() => document.querySelector('[data-example="dot"]').click())
    await page.waitForFunction(() => document.querySelector('#lifeSay').textContent === 'Healthy in every 4.x release.')
    assert.equal(await page.inputValue('#lifePkg'), 'lodash')
    await context.close()
  })
  await check('links from version 1 still give their answer', async () => {
    const { context, page } = await setup((pkg, v) => `export default () => { if (${n(v)} < 2) throw Error('no'); return ${n(v)} < 4 }`)
    const old = (want, code) => `#see=life&way=true&pkg=jar&major=1&want=${want}&code=${encodeURIComponent(code)}`
    for (const [want, said] of [['true', 'First seen in 1.0.4. Still alive.'], ['runs', 'First seen in 1.0.0. Gone in 1.0.2.'], ['throws', 'Born in 1.0.2. Still alive.']]) {
      await page.goto('about:blank')
      await page.goto(HOME + old(want, 'm();'))
      assert.equal((await go(page)).replace('Born in 1.0.4', 'First seen in 1.0.4'), said, want)
    }
    await context.close()
  })
}
