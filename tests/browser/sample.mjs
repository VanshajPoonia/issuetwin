// The example beside the form: real, marked as one and gone as soon as there is a result.
import assert from 'node:assert/strict'
import { fake, meta, open, run, settled, text } from './fake.mjs'
import { write } from '../../js/link.js'

export default async function ({ browser, check }) {
  async function setup(hash) {
    const context = await browser.newContext()
    const net = await fake(context, { packages: { jar: meta(['1.0.0']) }, release: () => 'export default () => true' })
    return { context, net, ...await open(context, hash) }
  }

  await check('the example is real, asks nobody outside and leaves with the first result', async () => {
    const { context, page, net, errors } = await setup()
    await page.waitForSelector('#lifeSample .jars li')
    assert.equal(await text(page, '#lifeSample .told'), 'First seen in 4.1.0. Gone in 4.17.17.')
    assert.equal(await page.locator('#lifeSample li.bug').count(), 46)
    assert.deepEqual(net.outside(), [])
    await run(page, { pkg: 'jar', code: 'm()' })
    await settled(page)
    assert.equal(await text(page, '#lifeSay'), 'Healthy in every 1.x release.')
    assert.equal(await page.locator('#lifeSample').isVisible(), false)
    assert.deepEqual(errors, [])
    await context.close()
  })

  await check('a shared link shows no example', async () => {
    const { context, page } = await setup(write({ see: 'life', way: 'true', pkg: 'jar', major: '1', want: 'true', codes: ['m()'] }))
    await page.waitForSelector('#lifeSample .jars li', { state: 'attached' })
    assert.equal(await page.locator('#lifeSample').isVisible(), false)
    await context.close()
  })

  await check('My project lists the bugs we know until there is a result', async () => {
    const { context, page } = await setup('#see=project')
    await page.waitForSelector('#projectSample li')
    assert.equal(await text(page, '#projectSample li >> nth=0'), 'One hour counts as 1 month and 28 daysdate-fnsSeen in 2 of the 49 releases that could run')
    assert.deepEqual([await page.locator('#projectSample li').count(), await page.locator('#projectSample a').getAttribute('href')], [5, 'bugs/'])
    await page.fill('#projectText', '{"dependencies":{"lodash":"4.17.15"}}')
    await page.click('#projectGo')
    await page.waitForSelector('#projectRows > li')
    assert.equal(await page.locator('#projectSample').isVisible(), false)
    await context.close()
  })
}
