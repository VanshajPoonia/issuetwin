// Which of the gone names your own code asks for. Only import lines are read and nothing is sent.
import assert from 'node:assert/strict'
import { meta, text } from './fake.mjs'
import { setup } from './project.mjs'

const names = (...list) => list.map(n => `export const ${n} = 1`).join('; ')

export default async function ({ browser, check }) {
  await check('the names that are gone and used are marked, from import lines alone', async () => {
    const { context, page, look, asked, errors } = await setup(browser, { zod: meta(['3.22.4', '4.1.5']), same: meta(['1.0.0', '2.0.0']) },
      (pkg, v) => pkg === 'zod' && v === '3.22.4' ? names('ZodEffects', 'late', 'string', 'oboe') : names('string'))
    await page.fill('#projectText', '{"dependencies":{"same":"1.0.0"}}')
    await page.click('#projectGo')
    await page.waitForFunction(() => document.querySelector('#projectClose').checkVisibility())
    assert.equal(await page.locator('#projectUse').isVisible(), false, 'nothing is gone, so nothing to ask')
    await look('{"dependencies":{"zod":"3.22.4","same":"1.0.0"}}')
    assert.equal(await text(page, '#projectUse label'), 'Which of them do you use?')
    const before = asked().length, used = page.locator('#projectRows > li').first().locator('.used')
    const paste = async code => {
      await page.fill('#projectCode', code)
      return (await used.textContent()).trim()
    }
    assert.equal(await paste("// import { oboe } from 'zod'\nimport {\n  ZodEffects,\n  late as soon,\n  string\n} from 'zod'\nz.oboe()"), 'Your code uses 2 of them: ZodEffects, late.')
    assert.deepEqual(await page.locator('#projectRows .gone .hit').allTextContents(), ['ZodEffects', 'late'])
    assert.equal(await paste("const { late } = require('zod')"), 'Your code uses 1 of them: late.')
    assert.equal(await paste("import * as z from 'zod'\nz.late()"), "Your code takes all of zod at once, so we can't see which names it uses.")
    assert.equal(await paste("import { string } from 'zod'"), 'Your import lines name none of them.')
    assert.equal(await paste("import { late } from 'zod/v4'"), '')
    assert.match(await text(page, '#projectUse'), /We found no import of these packages in your code\./)
    assert.equal(await page.locator('#projectRows .hit').count(), 0)
    assert.equal(asked().length, before)
    // The code stays and is read again for the next result.
    await page.fill('#projectCode', "import { late } from 'zod'")
    await look('{"dependencies":{"zod":"3.22.4"}}')
    assert.equal((await used.textContent()).trim(), 'Your code uses 1 of them: late.')
    assert.deepEqual(errors, [])
    await context.close()
  })
}
