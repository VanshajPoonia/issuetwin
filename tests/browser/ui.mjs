// Both widths, keyboard only, reduced motion and contrast. Screenshots go to shots/.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { alone, fake, meta, open, settled, text, frames, byHand } from './fake.mjs'

const SIZES = { wide: { viewport: { width: 1280, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } }
const ALLOWED = /^(http:\/\/127\.0\.0\.1:8940|https:\/\/registry\.npmjs\.org|https:\/\/cdn\.jsdelivr\.net)\//
const LOCK = JSON.stringify({ lockfileVersion: 3, packages: { '': { dependencies: { lodash: '^4.17.15', minimist: '^1.2.8', dayjs: '^1.5.20' } }, 'node_modules/lodash': { version: '4.17.15' }, 'node_modules/minimist': { version: '1.2.8' }, 'node_modules/dayjs': { version: '1.5.20' } } })

const PARTS = {
  life: { button: '#lifeGo', go: async page => { await page.fill('#lifePkg', 'lodash'); await page.fill('#lifeCode', "m.pick({ 'a.b': 1, a: { b: 2 } }, 'a.b')['a.b'] === 1") } },
  update: {
    button: '#updateGo',
    go: async page => {
      await page.fill('#updatePkg', 'lodash')
      await page.fill('#updateFrom', '4.16.6')
      await page.fill('#updateTo', '4.17.0')
      await page.fill('#updateLines textarea', "m.pick({ 'a.b': 1, a: { b: 2 } }, 'a.b')['a.b'] === 1")
    }
  },
  project: { button: '#projectGo', go: async page => page.fill('#projectText', LOCK) }
}

// Every visible thing you can press is at least 44 px high.
export const small = page => page.evaluate(() => [...document.querySelectorAll('a, button, select, textarea, summary, input:not([type="radio"]), label:has(input[type="radio"])')]
  .filter(node => node.checkVisibility())
  .map(node => [node.tagName, node.textContent.trim().slice(0, 30), Math.round(node.getBoundingClientRect().height)])
  .filter(([, , height]) => height < 44))

// The lowest contrast of any visible text against what lies under it.
export const contrast = page => page.evaluate(() => {
  // A colour halfway through its fade is not what anybody reads.
  for (const fade of document.getAnimations()) fade.finish()
  // Chrome gives a mixed colour as color(srgb 0.9 0.8 0.7), from 0 to 1.
  const light = colour => {
    if (!/^(rgba?\(|color\(srgb )/.test(colour)) throw Error(`cannot read ${colour}`)
    return colour.match(/[\d.]+(e-?\d+)?/g).slice(0, 3).map(Number).map(c => colour.startsWith('color(srgb ') ? c : c / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
      .reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0)
  }
  const under = node => { for (; node; node = node.parentElement) { const bg = getComputedStyle(node).backgroundColor; if (bg !== 'rgba(0, 0, 0, 0)') return bg } }
  let worst = [99, '']
  for (const node of document.querySelectorAll('body *')) {
    const own = [...node.childNodes].some(c => c.nodeType === 3 && c.textContent.trim()) || node.matches('textarea, input[type="text"], select')
    if (!own || !node.checkVisibility() || node.closest('.sr')) continue
    const a = light(getComputedStyle(node).color), b = light(under(node))
    const ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
    if (ratio < worst[0]) worst = [ratio, `${node.tagName} ${node.textContent.trim().slice(0, 30)}`]
  }
  return worst
})

export default async function ({ browser, check }) {
  mkdirSync('shots', { recursive: true })

  for (const [size, options] of Object.entries(SIZES)) {
    await check(`${size}: every part fits, before and after a run`, async () => {
      const context = await browser.newContext(options)
      await context.route('**/*', route => ALLOWED.test(route.request().url()) ? route.continue() : route.abort())
      const { page, errors } = await open(context)
      const notes = []
      for (const [name, part] of Object.entries(PARTS)) {
        if (name === 'update') await byHand(page)
        if (name === 'project') await page.click('nav a[data-see="project"]')
        await page.waitForTimeout(150)
        const look = async when => {
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${when} is too wide`)
          assert.deepEqual(await small(page), [], `${name} ${when}`)
          const [ratio, where] = await contrast(page)
          assert.ok(ratio >= 4.5, `${name} ${when} contrast ${ratio} at ${where}`)
          await page.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0) })
          // With a result the bar of My project stays put and the next step is on a row.
          if (size === 'phone' && !(name === 'project' && when === 'after')) {
            const box = await page.locator(part.button).boundingBox(), middle = box.y + box.height / 2
            assert.ok(middle > 844 * 2 / 3 && middle < 844, `${name} ${when} main button at ${Math.round(middle)} of 844`)
            notes.push(`${name} ${when} button at ${Math.round(middle)}`)
            // Nothing may be drawn over the button, wherever the page is scrolled.
            const covered = await page.locator(part.button).evaluate(button => {
              for (let y = 0; y < document.body.scrollHeight - innerHeight; y += 20) {
                scrollTo(0, y)
                const r = button.getBoundingClientRect()
                for (const x of [.1, .25, .5, .75, .9]) {
                  const top = document.elementFromPoint(r.x + r.width * x, r.y + r.height / 2)
                  if (r.bottom <= innerHeight && r.top >= 0 && top !== button) return `${top?.className || top?.tagName} at scroll ${y}`
                }
              }
              scrollTo(0, 0)
              return ''
            })
            assert.equal(covered, '', `${name} ${when} something covers the button`)
            await page.evaluate(() => scrollTo(0, 0))
            await page.screenshot({ path: `shots/${size}-${name}-${when}-screen.png`, animations: 'disabled' })
          }
          await page.screenshot({ path: `shots/${size}-${name}-${when}.png`, fullPage: true, animations: 'disabled' })
          return ratio
        }
        await look('before')
        await part.go(page)
        await page.click(part.button)
        await page.waitForFunction(name => document.querySelector(`#${name}Say`).textContent && !/^(Opening|Checking)/.test(document.querySelector(`#${name}Say`).textContent), name, { timeout: 60000 })
        await settled(page, part.button)
        const ratio = await look('after')
        if (size === 'phone') {
          // The button is drawn under the results, so Tab reaches it after them. In part 1 it stands above them, so the GitHub part comes next.
          await page.locator(`#${name} .results button`).last().focus()
          await page.keyboard.press('Tab')
          assert.equal(await page.evaluate(() => document.activeElement.id === 'readme' ? 'readme' : document.activeElement.className), { life: 'readme', update: 'main', project: '' }[name], `${name}: Tab order does not follow the screen`)
        }
        notes.push(`${name} "${await text(page, `#${name}Say`)}" lowest contrast ${ratio.toFixed(1)}`)
      }
      assert.deepEqual(errors, [])
      await context.close()
      return notes.join('; ')
    })
  }

  const slowly = async options => {
    const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'], ...options })
    await fake(context, { packages: { lodash: meta(Array.from({ length: 24 }, (_, i) => `4.0.${i}`)) }, release: async (pkg, v) => {
      await new Promise(done => setTimeout(done, 250))
      return `export default () => ${Number(v.split('.')[2]) < 3}; export const zipObjectDeep = () => {}; export const pick = () => ({})`
    } })
    return { context, ...await open(context) }
  }

  await check('keyboard only: nav, run, Stop, copy and link in all three parts', async () => {
    const { context, page, errors } = await slowly(SIZES.wide)
    const focused = () => page.evaluate(() => (document.activeElement.textContent.trim() || document.activeElement.id || document.activeElement.tagName).slice(0, 60))
    // Tab until the wanted thing has focus. Every stop on the way must show it.
    async function tab(wanted, key = 'Tab') {
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press(key)
        const at = await page.evaluate(() => {
          const node = document.activeElement
          if (node === document.body) return null
          const box = node.getBoundingClientRect()
          // A radio is see through, so its label has to show the ring.
          const ring = node.type === 'radio' ? node.closest('label') : node
          return { outline: getComputedStyle(ring).outlineStyle, seen: box.bottom > 0 && box.top < innerHeight }
        })
        if (!at) continue
        assert.notEqual(at.outline, 'none', `no focus ring on ${await focused()}`)
        assert.ok(at.seen, `focus off screen on ${await focused()}`)
        if (wanted.test(await focused())) return
      }
      assert.fail(`never reached ${wanted}`)
    }
    async function runStopRunCopy(see) {
      await page.keyboard.press('Enter')
      assert.equal(await focused(), 'Stop')
      await page.waitForTimeout(500)
      await page.keyboard.press('Escape')
      assert.deepEqual([await focused(), await frames(page)], ['Stop', 1], 'Escape changes nothing')
      await page.keyboard.press('Enter')
      await page.waitForFunction(() => document.activeElement.textContent === 'Run the rest')
      await page.keyboard.press('Enter')
      await page.waitForFunction(() => document.activeElement.textContent !== 'Stop', null, { timeout: 30000 })
      assert.notEqual(await page.evaluate(() => document.activeElement.tagName), 'BODY', 'focus is not lost')
      const said = await text(page, `#${see}Say`)
      await tab(/^Copy the link$/, 'Shift+Tab')
      const copied = await alone(async () => {
        await page.keyboard.press('Enter')
        await page.waitForFunction(() => document.activeElement.textContent === 'Copied')
        return page.evaluate(() => navigator.clipboard.readText())
      })
      assert.match(copied, new RegExp(`#see=${see}&`))
      return said
    }

    await tab(/^Find the release$/)
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.activeElement.textContent === 'Which release broke it?')
    await tab(/^lifeCode$/)
    await page.keyboard.type("import { pick } from 'lodash'")
    await page.keyboard.press('Enter')
    await page.keyboard.type('pick()')
    await tab(/^Run it$/)
    const life = await runStopRunCopy('life')
    await tab(/^My project$/, 'Shift+Tab')
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.activeElement.textContent === 'What does updating break?')
    await tab(/^Check one package with a line of your own$/)
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.activeElement.textContent === 'Will this update break me?')
    await tab(/^updatePkg$/)
    await page.keyboard.type('lodash')
    await tab(/^updateFrom$/)
    await page.keyboard.type('4.0.0')
    await tab(/^updateLine1$/)
    await page.keyboard.type('m()')
    await tab(/^Check the update$/)
    const update = await runStopRunCopy('update')

    await tab(/^My project$/, 'Shift+Tab')
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.activeElement.textContent === 'What does updating break?')
    await tab(/^projectText$/)
    await page.keyboard.insertText(LOCK)
    await tab(/^Check my packages$/)
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.querySelector('#projectClose').checkVisibility())
    // The same button, and the focus stayed on it.
    assert.equal(await focused(), 'Check my packages')
    await tab(/^The report$/)
    await tab(/^Run it here$/)
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.activeElement.textContent === 'Which release broke it?')
    assert.deepEqual(errors, [])
    await context.close()
    return `${life} | ${update}`
  })

  await check('reduced motion stops all movement, otherwise only the beetle drops', async () => {
    const seen = {}
    for (const reducedMotion of ['reduce', 'no-preference']) {
      const { context, page } = await slowly({ reducedMotion })
      await page.fill('#lifePkg', 'lodash')
      await page.fill('#lifeCode', 'm()')
      await page.click('#lifeGo')
      const moving = new Set()
      for (let i = 0; i < 30; i++) {
        await page.waitForTimeout(50)
        for (const a of await page.evaluate(() => document.getAnimations().map(a => JSON.stringify([a.animationName ?? a.constructor.name, a.effect.getTiming().duration, a.effect.target?.tagName, [...new Set(a.effect.getKeyframes().flatMap(k => Object.keys(k)))].filter(k => !['offset', 'computedOffset', 'easing', 'composite'].includes(k)).sort()])))) moving.add(a)
      }
      seen[reducedMotion] = [...moving]
      await context.close()
    }
    assert.deepEqual(seen.reduce, [])
    // A colour that fades on a button is no movement.
    seen['no-preference'] = seen['no-preference'].filter(a => !/^\["CSSTransition".*\["(?:backgroundColor|boxShadow)"\]\]$/.test(a))
    assert.deepEqual(seen['no-preference'], [JSON.stringify(['drop', 200, 'IMG', ['opacity', 'transform']])])
    return seen['no-preference'].join()
  })
}
