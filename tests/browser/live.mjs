// The real npm and the real jsDelivr. Nothing else outside this machine is allowed.
import assert from 'node:assert/strict'
import { open, settled, text } from './fake.mjs'

const ALLOWED = /^(http:\/\/127\.0\.0\.1:8940|https:\/\/registry\.npmjs\.org|https:\/\/cdn\.jsdelivr\.net)\//

export default async function ({ browser, check }) {
  async function live(title, steps) {
    await check(title, async () => {
      const context = await browser.newContext()
      await context.route('**/*', route => ALLOWED.test(route.request().url()) ? route.continue() : route.abort())
      const { page, errors } = await open(context)
      try {
        const said = await steps(page)
        assert.deepEqual(errors.filter(e => !/cdn\.jsdelivr\.net|Content Security/.test(e)), [])
        return said
      } finally {
        await context.close()
      }
    })
  }
  const example = async (page, name) => {
    await page.click(`#life [data-example="${name}"]`)
    await page.waitForFunction(() => document.querySelector('#lifeGo').textContent === 'Stop')
    await settled(page)
    return text(page, '#lifeSay')
  }
  const facts = async page => (await page.locator('#lifeBody > p, #lifeBody .notes li').allTextContents()).join(' ')

  const starts = titles => titles.map(t => t.split(' ')[1].replace(',', ''))

  await live('a dot in lodash: true and false tell the story by themselves', async page => {
    const said = await example(page, 'dot')
    assert.equal(said, 'Born in 4.17.0. Gone in 4.17.2.')
    assert.match(await text(page, '#lifeBody .next'), /^It is gone since 4\.17\.2\./)
    return `${said} | ${await facts(page)}`
  })

  await live('a month in dayjs: one press says which answer is the bug', async page => {
    const said = await example(page, 'month')
    assert.match(said, /^The answer changed \d times\.$/)
    await page.locator('#lifeBody .answers li', { hasText: '2020-01-31' }).getByRole('button', { name: 'This is the bug' }).click()
    assert.match(await text(page, '#lifeSay'), /^First seen in 1\.4\.0\. Gone by 1\.5\.9\./)
    return `${said} ${await text(page, '#lifeSay')}`
  })

  await live('a second check in zod', async page => {
    const said = await example(page, 'id')
    const titles = await page.locator('#lifeBody .answers strong').allTextContents()
    assert.deepEqual(starts(titles).slice(1), ['1.8.0', '1.9.1'], titles.join(' | '))
    await page.locator('#lifeBody .answers li', { hasText: 'Invalid uuid' }).getByRole('button', { name: 'This is the bug' }).click()
    assert.match(await text(page, '#lifeSay'), /in 1\.8\.0\. Gone in 1\.9\.1\.$/)
    return `${said} ${await text(page, '#lifeSay')}`
  })

  await live('a part of dayjs comes from the same release', async page => {
    await page.fill('#lifeCode', "const dayjs = require('dayjs')\ndayjs.extend(require('dayjs/plugin/localizedFormat'))\ntypeof dayjs")
    await page.click('#lifeGo')
    await settled(page)
    const broken = await page.locator('#lifeBody .answers li', { hasText: 'Stopped' }).locator('strong').allTextContents()
    assert.ok(broken.some(t => / 1\.9\.2, 1 release/.test(t)), broken.join(' | '))
    return `${await text(page, '#lifeSay')} ${broken.join(' | ')}`
  })

  await live('update lodash 4.16.6 to 4.17.0', async page => {
    await page.click('nav a[data-see="update"]')
    await page.fill('#updatePkg', 'lodash')
    await page.fill('#updateFrom', '4.16.6')
    await page.fill('#updateTo', '4.17.0')
    await page.fill('#updateLines textarea', "m.pick({ 'a.b': 1, a: { b: 2 } }, 'a.b')['a.b'] === 1")
    await page.click('#updateGo')
    await settled(page, '#updateGo')
    const line = await page.locator('#updateBody strong').textContent()
    assert.equal(line, 'Breaks in 4.17.0.')
    return `${await text(page, '#updateSay')} ${line}`
  })

  // Each release must say the same whether we list the package or ask for the one name.
  for (const [pkg, name] of [['date-fns', 'format'], ['uuid', 'v4']]) {
    await live(`${pkg}: listing m finds ${name} wherever it is a function`, async page => {
      const rows = async line => {
        await page.fill('#lifePkg', pkg)
        await page.fill('#lifeCode', line)
        await page.click('#lifeGo')
        await page.waitForFunction(() => document.querySelector('#lifeGo').textContent === 'Stop')
        await settled(page)
        return [await text(page, '#lifeSay'), await page.locator('#lifeBody .jars li').evaluateAll(all => all.map(li => li.title))]
      }
      const [listed, a] = await rows(`Object.keys(m).includes('${name}')`)
      const [asked, b] = await rows(`typeof m.${name} === 'function'`)
      assert.deepEqual(a, b)
      assert.equal(listed, asked)
      return `${listed} ${a.length} releases`
    })
  }

  await live('express, newest', async page => {
    await page.fill('#lifePkg', 'express')
    await page.fill('#lifeCode', "typeof m === 'function'")
    await page.click('#lifeGo')
    await settled(page)
    const why = await page.locator('#lifeBody details').textContent()
    assert.equal(await text(page, '#lifeSay'), "This could not run in any release. So we don't know.")
    assert.match(why, /no browser build/)
    return `${await text(page, '#lifeSay')} | ${why.slice(0, 160)}`
  })

  await live('a package npm does not have', async page => {
    await page.fill('#lifePkg', 'no-such-package-issuetwin-1')
    await page.fill('#lifeCode', 'm()')
    await page.click('#lifeGo')
    await settled(page)
    assert.equal(await text(page, '#lifeSay'), 'npm does not know “no-such-package-issuetwin-1”.')
    return await text(page, '#lifeSay')
  })
}
