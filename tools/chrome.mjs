// Talks to the Chrome that is already on the computer, over a pipe. No dependency and no open port.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PLACES = {
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'],
  linux: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium', '/usr/bin/microsoft-edge', '/usr/bin/brave-browser'],
  win32: ['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA'].flatMap(k => process.env[k] ? ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe', 'BraveSoftware/Brave-Browser/Application/brave.exe'].map(at => join(process.env[k], at)) : [])
}
// A CHROME_PATH that leads nowhere is not swapped for another browser.
export const findChrome = () => (process.env.CHROME_PATH ? [process.env.CHROME_PATH] : PLACES[process.platform] ?? []).find(p => existsSync(p))

// Only what a browser needs to start, so a token in the environment stays out of its reach.
const KEEP = ['PATH', 'HOME', ...process.platform === 'win32' ? ['SYSTEMROOT', 'TEMP', 'USERPROFILE', 'LOCALAPPDATA'] : []]
const environment = () => Object.fromEntries(KEEP.flatMap(k => process.env[k] === undefined ? [] : [[k, process.env[k]]]))

// Never --no-sandbox. The box is only as closed as the browser.
const FLAGS = ['--headless=new', '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--disable-sync', '--disable-breakpad', '--use-mock-keychain', '--password-store=basic']

const START_WITHIN = 30000
// chrome says what went wrong: it did not start, or it closed later.
const failed = chrome => Object.assign(Error(`Chrome ${chrome}`), { chrome })

export function openChrome(path) {
  const dir = mkdtempSync(join(tmpdir(), 'issuetwin-'))
  const remove = () => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
  let child
  try {
    child = spawn(path, [...FLAGS, `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], env: environment() })
  } catch {
    remove()
    throw failed('start')
  }
  const waiting = new Map()
  let id = 0, rest = '', closed = false, answered = false
  const gone = new Promise(done => { child.once('exit', done); child.once('error', done) })
  gone.then(() => {
    closed = true
    for (const { fail } of waiting.values()) fail(failed(answered ? 'closed' : 'start'))
  })
  // Writing to a browser that just left is not an error of its own. Its exit says it.
  child.stdio?.[3]?.on('error', () => {})
  child.stdio?.[4]?.setEncoding('utf8').on('data', text => {
    const parts = (rest + text).split('\0')
    rest = parts.pop()
    for (const part of parts) {
      let said
      try {
        said = JSON.parse(part)
      } catch {
        // Not a browser we can talk to. Its end is then told like any other.
        child.kill('SIGKILL')
        return
      }
      const { id, result, error } = said, want = waiting.get(id)
      if (!want) continue
      answered = true
      waiting.delete(id)
      error ? want.fail(Error(error.message)) : want.done(result)
    }
  })
  const send = (method, params = {}, sessionId) => new Promise((done, fail) => {
    if (closed) return fail(failed(answered ? 'closed' : 'start'))
    waiting.set(++id, { done, fail })
    child.stdio?.[3]?.write(`${JSON.stringify({ id, method, params, sessionId })}\0`)
  })
  return {
    // Opens a page, waits for it and gives back a way to run one of our functions inside it.
    async page(url) {
      let timer
      const late = new Promise((_, fail) => { timer = setTimeout(fail, START_WITHIN, failed('start')) })
      const { targetId } = await Promise.race([send('Target.createTarget', { url: 'about:blank' }), late]).finally(() => clearTimeout(timer))
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
      await send('Page.enable', {}, sessionId)
      await send('Page.navigate', { url }, sessionId)
      const evaluate = async (fn, arg) => {
        const { result, exceptionDetails } = await send('Runtime.evaluate', { expression: `(${fn})(${JSON.stringify(arg ?? null)})`, awaitPromise: true, returnByValue: true }, sessionId)
        if (exceptionDetails) throw Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
        return result.value
      }
      for (let i = 0; i < 200 && !await evaluate("() => location.href !== 'about:blank' && document.readyState === 'complete'"); i++) await new Promise(r => setTimeout(r, 50))
      return { evaluate }
    },
    async close() {
      send('Browser.close').catch(() => {})
      const timer = setTimeout(() => child.kill('SIGKILL'), 3000)
      await gone
      clearTimeout(timer)
      remove()
    }
  }
}
