// Start from the issue: read it, run it, take the answer back. GitHub and npm are both fake.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fake, meta, open, settled, text, HOME } from './fake.mjs'

const T = '```', n = v => Number(v.split('.')[2])
// meta() dates a release every 40 days from 1 January 2020, so the 3.x ones come after the issue.
const VERSIONS = ['1.0.0', '1.0.1', '1.0.2', '1.0.3', '1.0.4', '3.0.0', '3.0.1']
const REPO = { repository: 'github:colinhacks/zod' }
const LINK = 'https://github.com/colinhacks/zod/issues/91'
const CODE = "import { check } from 'zod'\n\nconst n = 1\ncheck(n) === true"
const fenced = code => `It broke\n\n${T}ts\n${code}\n${T}\n`
const ISSUE = { title: 'It broke', state: 'open', created_at: '2020-07-17T10:00:00Z', body: fenced(CODE) }
const HEADERS = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'x-ratelimit-remaining, x-ratelimit-reset' }

export default async function ({ browser, check }) {
  // issues: { number: { status, headers, body, issue, wait } }, null hangs up.
  async function setup({ issues = { 91: {} }, release = () => 'export const check = () => true', packages = { zod: meta(VERSIONS, REPO) }, manifest, hash, ...options } = {}) {
    const context = await browser.newContext({ acceptDownloads: true, ...options })
    context.setDefaultTimeout(8000)
    // The other parts run beside this one and share the clipboard, so each page keeps its own copy.
    await context.addInitScript(() => { navigator.clipboard.writeText = async text => { window.copied = text } })
    const net = await fake(context, { packages, release }), asked = [], all = []
    context.on('request', r => all.push(r.url()))
    await context.route('https://api.github.com/**', async route => {
      const request = route.request()
      asked.push({ url: request.url(), accept: request.headers().accept })
      const number = request.url().split('/').pop(), answer = Object.hasOwn(issues, number) ? issues[number] : { status: 404 }
      if (answer === null) return route.abort()
      await answer.wait
      return route.fulfill({ status: answer.status ?? 200, headers: { ...HEADERS, ...answer.headers }, body: answer.body ?? JSON.stringify({ ...ISSUE, ...answer.issue }) }).catch(() => {})
    })
    await context.route('https://cdn.jsdelivr.net/gh/**', route => route.fulfill(manifest ? { headers: HEADERS, json: manifest } : { status: 404, headers: HEADERS }))
    // Nothing here ever goes to GitHub itself.
    await context.route('https://github.com/**', route => route.abort())
    const opened = await open(context, hash)
    return { context, net, asked, ...opened, outside: () => all.filter(u => !u.startsWith(HOME) && !/^(?:blob|data):/.test(u)) }
  }
  // A paste over everything, with the events a browser sends. The part paste does it with a keyboard.
  const paste = (page, what) => page.locator('#lifeCode').evaluate((area, text) => {
    area.focus()
    area.select()
    area.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertFromPaste', bubbles: true }))
    area.value = text
    area.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', bubbles: true }))
  }, what)
  const press = async page => { await page.click('#lifeGo'); await settled(page) }
  // Reads the issue. The next press comes after somebody looked at the code.
  const readIt = async page => { await press(page); await page.waitForTimeout(450) }
  const value = (page, ...at) => Promise.all(at.map(a => page.inputValue(a)))
  const issueAt = number => `https://github.com/colinhacks/zod/issues/${number}`

  await check('an issue link turns the button into Read issue 91 and one press only reads', async () => {
    const { context, page, net, asked, outside, errors } = await setup()
    await paste(page, LINK)
    assert.equal(await text(page, '#lifeGo'), 'Read issue 91')
    await page.waitForTimeout(300)
    assert.deepEqual([asked.length, outside()], [0, []], 'a paste asks nothing')
    await press(page)
    assert.deepEqual([...await value(page, '#lifeCode', '#lifePkg'), await text(page, '#lifeGo'), await text(page, '#lifeSay')], [CODE, 'zod', 'Run it', ''])
    assert.deepEqual(asked, [{ url: 'https://api.github.com/repos/colinhacks/zod/issues/91', accept: 'application/vnd.github.raw+json' }])
    assert.match(await text(page, '#lifeTook'), /^Issue 91 of colinhacks\/zod, from 17 July 2020\..*Read the code, then run it\./)
    assert.deepEqual(net.releases(), [], 'nothing ran')
    assert.match(await page.locator('footer').textContent(), /An issue link is read from GitHub by your browser\. If you open an issue by changing its address, our host sees that address\./)
    assert.deepEqual(errors, [])
    await context.close()
  })

  await check('every error keeps the link and the button', async () => {
    const reset = Math.floor(Date.now() / 60000) * 60 + 3600
    const { context, page } = await setup({ issues: {
      1: { status: 404 }, 2: { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) } },
      3: null, 4: { body: '' }, 5: { issue: { body: 'It just broke.' } }, 6: { status: 403 }
    } })
    const until = await page.evaluate(at => { const d = new Date(at * 1000); return [d.getHours(), d.getMinutes()].map(x => String(x).padStart(2, '0')).join(':') }, reset)
    const busy = 'GitHub did not give the issue just now. Try again in a minute or paste its text.'
    for (const [number, said] of [
      [1, 'GitHub does not show this issue. It can be private, moved or gone. Paste its text instead.'],
      [2, `GitHub lets one network read 60 issues an hour without an account. That is used up until ${until}. Paste the text instead.`],
      [3, "We can't reach GitHub. Paste the text instead."],
      [4, busy],
      [5, 'We found no code in this issue that we can run. Code in the comments is not read. Paste the code you want to run.'],
      [6, busy]
    ]) {
      await paste(page, issueAt(number))
      await press(page)
      assert.deepEqual([await text(page, '#lifeSay'), await text(page, '#lifeGo'), ...await value(page, '#lifeCode'), await text(page, '#lifeTook')], [said, `Read issue ${number}`, issueAt(number), ''], String(number))
    }
    await context.close()
  })

  await check('npm down after the issue was read keeps the code and says so', async () => {
    const { context, page } = await setup()
    await page.route('https://registry.npmjs.org/**', route => route.abort())
    await paste(page, LINK)
    await press(page)
    assert.deepEqual([await text(page, '#lifeSay'), ...await value(page, '#lifeCode')], ["We can't reach npm. Check your connection.", CODE])
    await context.close()
  })

  await check('an issue that names no package asks for it', async () => {
    const { context, page } = await setup({ issues: { 91: { issue: { body: fenced('check() === true') } } }, packages: { zod: meta(VERSIONS) } })
    await paste(page, LINK)
    await press(page)
    assert.equal(await text(page, '#lifeNeed'), 'Which package is it? The issue does not say.')
    assert.deepEqual([await page.evaluate(() => document.activeElement.id), ...await value(page, '#lifeCode', '#lifePkg')], ['lifePkg', 'check() === true', ''])
    await context.close()
  })

  await check('the package.json of the repo names the package if npm says it lives there', async () => {
    const issues = { 91: { issue: { body: fenced('check() === true') } } }
    for (const [repository, said] of [['github:JAR-org/Mono', 'jar'], ['github:somebody/else', '']]) {
      const { context, page } = await setup({ issues, manifest: { name: 'jar' }, packages: { jar: meta(['1.0.0'], { repository }) } })
      await paste(page, 'https://github.com/jar-org/mono/issues/91')
      await press(page)
      assert.deepEqual(await value(page, '#lifePkg'), [said], repository)
      await context.close()
    }
  })

  await check('only the newest link is read and a double press reads once', async () => {
    let let1
    const wait = new Promise(done => { let1 = done })
    const { context, page, asked } = await setup({ issues: { 91: { wait }, 92: { issue: { body: fenced("import { check } from 'zod'\ncheck(92)") } } } })
    await paste(page, LINK)
    // Both in one moment, because a busy computer can hold the second press back until it means stop.
    await page.locator('#lifeGo').evaluate(button => { button.click(); button.click() })
    await page.waitForTimeout(300)
    assert.deepEqual([asked.length, await text(page, '#lifeGo')], [1, 'Stop'], 'a double press reads once')
    await paste(page, issueAt(92))
    await page.waitForFunction(() => document.querySelector('#lifeGo').textContent === 'Read issue 92')
    await press(page)
    let1()
    await page.waitForTimeout(300)
    assert.deepEqual(await value(page, '#lifeCode'), ["import { check } from 'zod'\ncheck(92)"])
    assert.match(await text(page, '#lifeTook'), /^Issue 92 of/)
    await context.close()
  })

  await check('a press that follows the read at once runs nothing', async () => {
    const { context, page, net } = await setup()
    await paste(page, LINK)
    await page.click('#lifeGo')
    // Pressed inside the page, because a press from outside can come too late on a busy computer.
    await page.waitForFunction(() => {
      const button = document.querySelector('#lifeGo'), read = button.textContent === 'Run it'
      if (read) button.click()
      return read
    })
    await page.waitForTimeout(600)
    assert.deepEqual([net.releases(), await text(page, '#lifeSay')], [[], ''])
    await press(page)
    assert.notEqual(net.releases().length, 0)
    await context.close()
  })

  await check('the body of an issue shows as text and nothing else', async () => {
    const code = "import { check } from 'zod'\n// </textarea><img src=x onerror=alert(1)>\ncheck()"
    const { context, page, errors } = await setup({ issues: { 91: { issue: { body: `<img src=y onerror=alert(2)>\n\n${fenced(code)}` } } } })
    const dialogs = []
    page.on('dialog', d => { dialogs.push(d.message()); d.dismiss() })
    await paste(page, LINK)
    await press(page)
    assert.deepEqual([...await value(page, '#lifeCode'), await page.locator('main img[src="x"], main img[src="y"]').count(), dialogs, errors], [code, 0, [], []])
    await context.close()
  })

  // Reads the issue and runs its code. Answers the next step.
  async function ran(page, link = LINK) {
    await paste(page, link)
    await readIt(page)
    await press(page)
    return page.locator('#lifeBody .next')
  }
  const back = page => page.locator('#lifeBody a.go', { hasText: 'Copy and open issue 91' })

  await check('the run starts on the line of that day and the next step goes back to the issue', async () => {
    const { context, page, errors } = await setup({ release: (pkg, v) => `export const check = () => ${v.startsWith('3') || n(v) < 3}` })
    await paste(page, LINK)
    await readIt(page)
    assert.deepEqual(await value(page, '#lifeReleases'), ['1'])
    assert.match(await text(page, '#lifeTook'), /from 17 July 2020\. We start with 1\.x, the newest line on that day\. Read the code, then run it\./)
    await press(page)
    assert.equal(await text(page, '#lifeSay'), 'Born in 1.0.3. Still alive in the newest 1.x.')
    const link = back(page)
    assert.deepEqual([await link.getAttribute('href'), await link.getAttribute('rel'), await link.getAttribute('target')], [LINK, 'noreferrer', '_blank'])
    assert.match(await text(page, '#lifeBody .next'), /^Copy and open issue 91Paste it at the bottom of the issue\. We send nothing\./)
    assert.deepEqual([await page.locator('#lifeBody .next .go').count(), await page.locator('#lifeBody .next button.quiet').allTextContents()], [1, ['Run it on 3.x too']])
    // The press copies the comment. The page does not leave.
    await page.evaluate(() => addEventListener('click', e => e.preventDefault(), true))
    await link.click()
    assert.match(await page.evaluate(() => window.copied), /^\*\*Born in 1\.0\.3\.[\s\S]*check\(n\) === true/)
    await page.click('#lifeBody >> text=Run it on 3.x too')
    await page.waitForFunction(() => document.querySelector('#lifeSay').textContent === 'Healthy in every 3.x release.')
    assert.equal(await back(page).count(), 1, 'still the same issue')
    assert.deepEqual(errors, [])
    await context.close()
  })

  await check('with an issue a live bug offers no new one and an update comes second', async () => {
    const packages = { zod: meta(VERSIONS.slice(0, 5), REPO) }
    for (const [release, said, second] of [
      [(pkg, v) => `export const check = () => ${n(v) < 3}`, /It is still there in 1\.0\.4, the newest release\./, []],
      [(pkg, v) => `export const check = () => ${n(v) !== 2}`, /It is gone since 1\.0\.3\./, ['Copy the install command']]
    ]) {
      const { context, page } = await setup({ packages, release })
      const next = await ran(page)
      assert.match(await next.textContent(), said)
      assert.deepEqual([await back(page).count(), await next.locator('button').allTextContents(), await page.locator('#lifeBody a[href*="/issues/new"]').count()], [1, second, 0])
      await context.close()
    }
  })

  await check('typing keeps the issue and replacing everything drops it', async () => {
    const { context, page } = await setup()
    await paste(page, LINK)
    await readIt(page)
    await page.focus('#lifeCode')
    await page.keyboard.press('End')
    await page.keyboard.type(' ')
    await press(page)
    assert.equal(await back(page).count(), 1)
    await paste(page, "import { check } from 'zod'\ncheck()")
    assert.deepEqual(await value(page, '#lifeReleases'), ['newest'], 'the line of the issue goes with its code')
    await press(page)
    assert.deepEqual([await back(page).count(), await text(page, '#lifeSay') !== ''], [0, true])
    await context.close()
  })

  await check('a package named by hand starts on the line of the issue too', async () => {
    const { context, page } = await setup({ issues: { 91: { issue: { body: fenced('z.check() === true') } } }, packages: { zod: meta(VERSIONS) } })
    await paste(page, LINK)
    await readIt(page)
    await page.fill('#lifePkg', 'zod')
    await press(page)
    assert.deepEqual([...await value(page, '#lifeReleases'), await text(page, '#lifeSay')], ['1', 'Healthy in every 1.x release.'])
    assert.equal(await back(page).count(), 1)
    await context.close()
  })

  const OPENS = 'This link opens an issue from GitHub. The button reads its code. Nothing runs before you press it again.'
  const SHARED = 'Somebody sent you this code. Read it first. It runs only when you press the button.'

  await check('a link with an issue or a text asks nothing before the press', async () => {
    for (const [hash, code, button] of [
      ['#see=life&issue=colinhacks/zod/91', LINK, 'Read issue 91'],
      [`#see=life&text=${encodeURIComponent(fenced(CODE))}`, CODE, 'Run it'],
      [`#see=life&text=${encodeURIComponent(CODE)}`, CODE, 'Run it']
    ]) {
      const { context, page, asked, outside } = await setup({ hash })
      await page.waitForTimeout(600)
      assert.deepEqual([outside(), asked], [[], []], hash)
      assert.deepEqual([await text(page, '#life .banner'), ...await value(page, '#lifeCode'), await text(page, '#lifeGo')], [button.startsWith('Read') ? OPENS : SHARED, code, button])
      await press(page)
      if (button === 'Run it') assert.equal(await text(page, '#lifeSay'), 'Healthy in every 3.x release.')
      else assert.deepEqual([asked.length, ...await value(page, '#lifeCode')], [1, CODE])
      await context.close()
    }
  })

  await check('a changed address opens the link and reads nothing by itself', async () => {
    const { context, page, asked, outside } = await setup()
    await page.goto(`${HOME}colinhacks/zod/issues/91`)
    await page.waitForTimeout(500)
    assert.equal(new URL(page.url()).hash, '#see=life&issue=colinhacks/zod/91')
    assert.deepEqual([...await value(page, '#lifeCode'), await text(page, '#lifeGo'), asked, outside()], [LINK, 'Read issue 91', [], []])
    await context.close()
  })

  await check('the bookmark link only says to drag it and a finger does not see it', async () => {
    const { context, page, errors } = await setup()
    assert.equal(await page.locator('#mark').count(), 1)
    await page.click('#mark')
    assert.deepEqual([await text(page, '#markSay'), page.url(), errors], ['Drag it up to your bookmarks. Pressing it here does nothing.', HOME, []])
    await context.close()
    const phone = await setup({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    assert.deepEqual([await phone.page.locator('#mark').count(), await phone.page.locator('#mark').isVisible()], [1, false])
    await phone.context.close()
  })

  await check('the bookmark takes the selected code to the page', async () => {
    const { context, page } = await setup()
    assert.equal(await page.locator('#mark').count(), 1)
    const href = await page.locator('#mark').getAttribute('href')
    assert.ok(href.startsWith('javascript:'), href)
    const opened = async code => {
      await page.evaluate(code => {
        window.open = (...args) => { window.opened = args }
        const pre = document.body.appendChild(Object.assign(document.createElement('pre'), { textContent: code }))
        getSelection().selectAllChildren(pre)
      }, code)
      await page.evaluate(decodeURIComponent(href.slice('javascript:'.length)))
      return page.evaluate(() => window.opened)
    }
    const [url, target, features] = await opened(CODE)
    assert.deepEqual([url.startsWith('https://issuetwin.pages.dev/#see=life&text='), target, features], [true, '_blank', 'noreferrer'])
    const other = await open(context, new URL(url).hash)
    assert.deepEqual(await value(other.page, '#lifeCode', '#lifePkg'), [CODE, 'zod'])
    assert.equal((await opened('x'.repeat(6000)))[0], 'https://issuetwin.pages.dev/')
    await context.close()
  })

  await check('the README button comes after a result and links the run', async () => {
    const { context, page } = await setup()
    const button = page.getByRole('button', { name: 'Copy a button for a README or an issue' })
    assert.equal(await page.locator('#readme').count(), 1)
    assert.equal(await button.isVisible(), false)
    await paste(page, CODE)
    await press(page)
    await button.click()
    const copied = await page.evaluate(() => window.copied)
    const found = /^\[<img src="https:\/\/issuetwin\.pages\.dev\/img\/run\.png" width="(\d+)" height="(\d+)" alt="See it run">\]\((https:\/\/issuetwin\.pages\.dev\/#see=life&way=changes&pkg=zod&[^)\s]+)\)$/.exec(copied)
    assert.ok(found, copied)
    const size = await page.evaluate(async () => { const img = new Image(); img.src = 'img/run.png'; await img.decode(); return [img.naturalWidth, img.naturalHeight] })
    assert.deepEqual(size, [found[1] * 2, found[2] * 2], 'twice the size it is shown at')
    await page.focus('#lifeCode')
    await page.keyboard.type(' ')
    assert.equal(await button.isVisible(), false, 'gone with the result')
    await context.close()
  })

  await check('a test file for code that says true and false', async () => {
    const { context, page, errors } = await setup({ packages: { zod: meta(VERSIONS.slice(0, 5), REPO) }, release: (pkg, v) => `export const check = () => ${n(v) < 3}` })
    await paste(page, CODE)
    await press(page)
    const button = page.getByRole('button', { name: 'Download a test' })
    const [download] = await Promise.all([page.waitForEvent('download'), button.click()])
    assert.equal(download.suggestedFilename(), 'issuetwin-zod.test.mjs')
    const file = readFileSync(await download.path(), 'utf8')
    assert.match(file, /^\/\/ [^\n]*1\.0\.2[^\n]*1\.0\.3[^\n]*\nimport test from 'node:test'\nimport assert from 'node:assert\/strict'\nimport \{ check \} from 'zod'\n/)
    assert.match(file, /\n {2}const n = 1\n {2}assert\.equal\(await \(check\(n\) === true\), true\)\n\}\)\n$/)
    assert.match(await text(page, '#lifeBody'), /For node:test\. We did not run it in Node\./)
    await paste(page, "import { check } from 'zod'\ncheck()\n'x'")
    await press(page)
    assert.deepEqual([await button.count(), errors], [0, []])
    await context.close()
  })
}
