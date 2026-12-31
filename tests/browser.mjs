// Real Chrome, always headless. Run all parts, or name some: npm run browser -- box live
import { createRequire } from 'node:module'
import { serve } from '../tools/serve.mjs'

const need = createRequire(process.env.PLAYWRIGHT_FROM ?? `${process.env.HOME}/Code/.worktrees/zenquanta-zq/package.json`)
const { chromium } = need('@playwright/test')
const PARTS = ['box', 'replies', 'proof', 'cases', 'share', 'project', 'first', 'sample', 'ui', 'live']

const names = process.argv.slice(2).length ? process.argv.slice(2) : PARTS
const server = await serve()
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let failed = 0
try {
  await Promise.all(names.map(async name => {
    const { default: part } = await import(`./browser/${name}.mjs`)
    const started = Date.now()
    const check = async (title, run) => {
      try {
        const note = await run()
        console.log(`ok   ${name}: ${title}${note ? ` -> ${note}` : ''}`)
      } catch (e) {
        failed++
        console.log(`FAIL ${name}: ${title}\n     ${String(e.message).split('\n').slice(0, 12).join('\n     ')}`)
      }
    }
    await part({ browser, check, server }).catch(e => { failed++; console.log(`FAIL ${name}: stopped\n     ${e.stack}`) })
    console.log(`     ${name} took ${((Date.now() - started) / 1000).toFixed(1)} s`)
  }))
} finally {
  await browser.close()
  server.close()
}
console.log(failed ? `${failed} failed` : 'all passed')
process.exitCode = failed ? 1 : 0
