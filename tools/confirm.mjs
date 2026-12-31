// Runs every bug in bugs/list.json on all releases in real Chrome and writes bugs/checked.json.
import { createRequire } from 'node:module'
import { readFile, writeFile, rename } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { serve } from './serve.mjs'

const root = name => fileURLToPath(new URL(`../bugs/${name}`, import.meta.url))

// Inside the page: the same engine the site uses.
async function measure({ pkg, line, want }) {
  const { load } = await import('/js/registry.js'), { startRun } = await import('/js/engine.js')
  const go = async rows => {
    const run = startRun({ pkg, rows, kind: 'line', code: line, want, onRow: (i, result) => Object.assign(rows[i], result), onCount: () => {} })
    return (await run.finished).end
  }
  const rows = (await load(pkg)).rows.map(r => ({ v: r.v, state: r.gone ? 'none' : 'wait' }))
  const end = await go(rows)
  const sample = ['bug', 'ok'].map(state => rows.find(r => r.state === state)).filter(Boolean)
  const again = sample.map(r => ({ v: r.v, state: 'wait' }))
  await go(again)
  return { end, releases: Object.fromEntries(rows.map(r => [r.v, r.state])), agrees: again.every((r, i) => r.state === sample[i].state) }
}

function refusal(entry, { end, releases, agrees }) {
  const states = Object.values(releases)
  if (end !== 'done') return `the run ended ${end}`
  if (!states.includes('bug') || !states.includes('ok')) return 'it needs at least one release with the bug and one healthy'
  if (!entry.source.startsWith('https:')) return 'the source is not an https address'
  return agrees ? null : 'a second run gave another answer'
}

// false leaves the old file exactly as it was.
export async function confirm({ page, list = root('list.json'), out = root('checked.json'), accept = false, log = console.log }) {
  const old = await readFile(out, 'utf8').then(JSON.parse, e => { if (e.code === 'ENOENT') return []; throw e })
  const checkedOn = new Date().toLocaleDateString('en-CA'), checked = []
  let changed = 0
  for (const entry of JSON.parse(await readFile(list, 'utf8'))) {
    const found = await page.evaluate(measure, entry)
    const why = refusal(entry, found)
    if (why) { log(`${entry.id}: ${why}. Nothing was written.`); return false }
    const before = old.find(e => e.id === entry.id)?.releases ?? {}
    for (const [v, state] of Object.entries(before)) {
      if (found.releases[v] !== state) { changed++; log(`${entry.id} ${v}: was ${state}, is ${found.releases[v] ?? 'missing'}`) }
    }
    const count = state => Object.values(found.releases).filter(s => s === state).length
    log(`${entry.id}: ${count('bug')} with the bug, ${count('ok')} healthy, ${count('none')} could not run`)
    checked.push({ ...entry, checkedOn, releases: found.releases })
  }
  if (changed && !accept) { log(`${changed} old answers changed. Run again with --accept to keep the new ones.`); return false }
  // Each release map stays on one line, so the file stays short as bugs are added.
  const written = JSON.stringify(checked, null, 1).replace(/"releases": \{[^}]*\}/g, map => map.replace(/\n\s*/g, ' '))
  await writeFile(`${out}.tmp`, `${written}\n`)
  await rename(`${out}.tmp`, out)
  log(`wrote ${checked.length} bugs, checked on ${checkedOn}`)
  return true
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const need = createRequire(process.env.PLAYWRIGHT_FROM ?? `${process.env.HOME}/Code/.worktrees/zenquanta-zq/package.json`)
  const { chromium } = need('@playwright/test')
  const server = await serve()
  let browser
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true })
    const page = await browser.newPage()
    await page.goto('http://127.0.0.1:8940/')
    process.exitCode = await confirm({ page, accept: process.argv.includes('--accept') }) ? 0 : 1
  } finally {
    await browser?.close()
    server.close()
  }
}
