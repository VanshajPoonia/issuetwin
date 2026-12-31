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
    await page.click(`[data-example="${name}"]`)
    await page.click('#lifeGo')
    await settled(page)
    return text(page, '#lifeSay')
  }
  const facts = async page => (await page.locator('#lifeBody > p, #lifeBody .notes li').allTextContents()).join(' ')

  await live('lodash 4.x, the key line', async page => {
    const said = await example(page, 'key')
    assert.equal(said, 'First seen in 4.1.0. Gone in 4.17.17.')
    return `${said} | ${await facts(page)}`
  })

  await live('minimist, all releases', async page => {
    const said = await example(page, 'flag')
    const lines = (await page.locator('#lifeBody > p').allTextContents()).filter(l => /^\d+\.x:/.test(l))
    assert.deepEqual(lines, ['0.x: First seen in 0.0.0. Gone in 0.2.1.', '1.x: First seen in 1.0.0. Gone in 1.2.2.'])
    return `${said} | ${await facts(page)}`
  })

  await live('dayjs 1.x, the month line', async page => {
    const said = await example(page, 'month')
    assert.equal(said, 'First seen in 1.4.0. Gone by 1.5.9. Back in 1.5.20. Gone in 1.5.21.')
    return `${said} | ${await facts(page)}`
  })

  await live('express, newest', async page => {
    await page.fill('#lifePkg', 'express')
    await page.fill('#lifeLine', "typeof m === 'function'")
    await page.click('#lifeGo')
    await settled(page)
    const why = await page.locator('#lifeBody details').textContent()
    assert.equal(await text(page, '#lifeSay'), "This line could not run in any release. So we don't know.")
    assert.match(why, /no browser build/)
    return `${await text(page, '#lifeSay')} | ${why.slice(0, 160)}`
  })

  await live('a package npm does not have', async page => {
    await page.fill('#lifePkg', 'no-such-package-issuetwin-1')
    await page.fill('#lifeLine', 'm()')
    await page.click('#lifeGo')
    await settled(page)
    assert.equal(await text(page, '#lifeSay'), 'npm does not know “no-such-package-issuetwin-1”.')
    return await text(page, '#lifeSay')
  })
}
