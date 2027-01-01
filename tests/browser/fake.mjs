// A fake npm and a fake jsDelivr. Nothing outside 127.0.0.1 is reached.
export const HOME = 'http://127.0.0.1:8940/'
// All pages of one Chrome share one clipboard, so only one at a time may put something in and take it out.
let turn = Promise.resolve()
export const alone = steps => turn = turn.then(steps, steps)

const CORS = { 'access-control-allow-origin': '*' }

export function meta(versions, extra = {}) {
  const list = Object.fromEntries(versions.map(v => [v, {}]))
  const time = Object.fromEntries(versions.map((v, i) => [v, new Date(Date.UTC(2020, 0, 1 + i * 40)).toISOString()]))
  return { 'dist-tags': { latest: versions.at(-1) }, versions: list, time, ...extra }
}

// packages: { name: npm answer }. release(pkg, v, route, part) returns a module source, a response or null to hang up.
export async function fake(context, { packages, release }) {
  const seen = []
  await context.route('**/*', async route => {
    const url = new URL(route.request().url())
    seen.push(url.href)
    if (url.host === '127.0.0.1:8940') return route.continue()
    if (url.host === 'registry.npmjs.org') {
      const name = decodeURIComponent(url.pathname.slice(1)), found = Object.hasOwn(packages, name) ? packages[name] : null
      // A number stands for the status npm answers with.
      if (typeof found === 'number') return route.fulfill({ status: found, headers: CORS, body: '' })
      return route.fulfill({ status: found ? 200 : 404, headers: CORS, contentType: 'application/json', body: JSON.stringify(found ?? { error: 'Not found' }) })
    }
    const at = /^\/npm\/((?:@[^/]+\/)?[^@/]+)@([^@/]+)\/(?:(.+)\/)?\+esm$/.exec(url.pathname)
    if (url.host !== 'cdn.jsdelivr.net' || !at) return route.abort()
    const answer = await release(at[1], at[2], route, at[3])
    if (answer === null) return route.abort()
    const reply = typeof answer === 'string' ? { status: 200, body: answer } : answer
    return route.fulfill({ contentType: 'text/javascript', ...reply, headers: CORS })
  })
  return { seen, outside: () => seen.filter(u => !u.startsWith(HOME)), releases: () => seen.filter(u => u.includes('/npm/')) }
}

// A page with its errors and blocked policy messages collected.
export async function open(context, hash = '') {
  const page = await context.newPage(), errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()) })
  await page.goto(HOME + hash)
  return { page, errors }
}

// Runs the engine in the page, past the form.
export const engine = (page, job) => page.evaluate(async job => {
  const { startRun } = await import('/js/engine.js')
  const rows = job.versions.map(v => ({ v, state: 'wait' })), got = []
  const end = await startRun({ ...job, rows, onRow: (i, r) => { got[i] = r }, onCount: () => {} }).finished
  return { ...end, got }
}, job)

export const text = async (page, at) => (await page.locator(at).textContent()).trim()
export const frames = page => page.locator('iframe').count()

// Fills part 1 and presses the button.
export async function run(page, { pkg, code }) {
  await page.fill('#lifePkg', pkg)
  await page.fill('#lifeCode', code)
  await page.click('#lifeGo')
}

// The form for one package and your own line sits inside My project.
export const byHand = async page => {
  await page.click('nav a[data-see="project"]')
  await page.click('#projectByHand')
}

// Waits until the button of a section is no longer Stop.
export const settled = (page, button = '#lifeGo') => page.waitForFunction(at => document.querySelector(at).textContent !== 'Stop', button, { timeout: 60000 })
