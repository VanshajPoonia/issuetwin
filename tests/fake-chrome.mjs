// Stands in for Chrome on the two pipes. It runs nothing and answers with what the test gave it.
import { writeFileSync, writeSync, mkdtempSync, chmodSync, rmSync } from 'node:fs'
import { Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const HERE = import.meta.url

let root

// A new folder for one test. All of them go when the test process ends.
export function scratch() {
  if (!root) {
    root = mkdtempSync(join(tmpdir(), 'issuetwin-test-'))
    process.on('exit', () => rmSync(root, { recursive: true, force: true }))
  }
  return mkdtempSync(join(root, 't-'))
}

// A file to use as CHROME_PATH. reply is what the page gives back. Without one the run hangs.
export function fakeChrome({ reply } = {}) {
  const dir = scratch(), path = join(dir, 'chrome'), log = join(dir, 'log.json')
  writeFileSync(path, `#!/usr/bin/env node\nimport(${JSON.stringify(HERE)}).then(m => m.run(${JSON.stringify({ reply, log })}))\n`)
  chmodSync(path, 0o755)
  return { path, log }
}

export function run({ reply, log }) {
  const seen = { pid: process.pid, argv: process.argv.slice(2), env: process.env }
  const note = () => writeFileSync(log, JSON.stringify(seen))
  const answer = (id, result) => writeSync(4, `${JSON.stringify({ id, result })}\0`)
  let rest = ''
  const pipe = new Socket({ fd: 3, readable: true, writable: false })
  pipe.setEncoding('utf8').on('end', () => process.exit(0)).on('data', text => {
    const parts = (rest + text).split('\0')
    rest = parts.pop()
    for (const { id, method, params } of parts.map(p => JSON.parse(p))) {
      if (method === 'Browser.close') process.exit(0)
      if (method !== 'Runtime.evaluate') answer(id, { targetId: 't', sessionId: 's' })
      else if (params.expression.includes('readyState')) answer(id, { result: { value: true } })
      else {
        seen.asked = params.expression
        note()
        if (reply) answer(id, { result: { value: reply } })
      }
    }
  })
  note()
}
