// Draws the pictures of the bug pages in real Chrome, with the card the tool draws. A picture that is there stays.
import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serve } from './serve.mjs'
import { checked, pictures } from './pages.mjs'

const dir = fileURLToPath(new URL('../img/bugs', import.meta.url))

async function inPage(input) {
  const { draw } = await import('/js/picture.js')
  const bytes = new Uint8Array(await (await draw(input)).arrayBuffer())
  return btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''))
}

const wanted = pictures(await checked())
await mkdir(dir, { recursive: true })
const found = await readdir(dir)
const missing = wanted.filter(p => !found.includes(basename(p.file)))
if (missing.length) {
  const need = createRequire(process.env.PLAYWRIGHT_FROM ?? new URL('../package.json', import.meta.url))
  const { chromium } = need('@playwright/test')
  const server = await serve(0)
  let browser
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true })
    const page = await browser.newPage()
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    for (const { file, input } of missing) {
      await writeFile(`${dir}/${basename(file)}`, Buffer.from(await page.evaluate(inPage, input), 'base64'))
      console.log(`drew ${file}`)
    }
  } finally {
    await browser?.close()
    server.close()
  }
}
const old = found.filter(name => !wanted.some(p => basename(p.file) === name))
for (const name of old) await unlink(`${dir}/${name}`)
console.log(`${wanted.length} pictures, ${missing.length} new, ${old.length} old ones taken away`)
