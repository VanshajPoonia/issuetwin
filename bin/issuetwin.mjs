#!/usr/bin/env node
// The same check as on the page, in the Chrome on this computer. No release is installed or run in Node.
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { check } from '../tools/run.mjs'
import { FORM, USAGE, NO_FILE, TOO_BIG, MOST_CODE, clean, plain, json } from '../tools/say.mjs'
import { stable } from '../js/versions.js'

const OPTIONS = { json: { type: 'boolean' }, releases: { type: 'string' }, from: { type: 'string' }, help: { type: 'boolean', short: 'h' } }

function wrong(why) {
  console.error(clean(why))
  return 2
}

// Gives the exit code.
async function main() {
  let values, positionals
  try {
    ({ values, positionals } = parseArgs({ allowPositionals: true, options: OPTIONS }))
  } catch {
    return wrong(FORM)
  }
  if (values.help) {
    console.log(USAGE)
    return 0
  }
  const [pkg, file, ...more] = positionals, { releases, from } = values
  const bad = !file || more.length || (releases !== undefined && !/^(all|\d{1,6})$/.test(releases)) || (from !== undefined && (!stable(from) || releases !== undefined))
  if (bad) return wrong(FORM)
  let code
  try {
    code = readFileSync(file === '-' ? 0 : file, 'utf8')
  } catch {
    return wrong(NO_FILE(file))
  }
  if (code.length > MOST_CODE) return wrong(TOO_BIG)
  const result = await check({ pkg, code, releases, from })
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  if (values.json) console.log(json(result, version))
  else (result.end === 'done' ? console.log : console.error)(plain(result))
  return result.exit
}

// A reader that stops early, such as head, is not our failure.
process.stdout.on('error', () => {})
// Node's own exit code for a crash is 1, which here would mean the bug is alive.
process.exitCode = await main().catch(e => {
  console.error(clean(String(e.message)))
  return 3
})
