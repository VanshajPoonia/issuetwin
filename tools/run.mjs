// The check for the command and the Action: our own files on a free local port and the Chrome on this computer.
import { serve } from './serve.mjs'
import { findChrome, openChrome } from './chrome.mjs'
import { STOP } from './say.mjs'

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP']
export const LIMIT = 600000

const inPage = async input => (await import('/js/job.js')).job(input)

// input is what job() in js/job.js takes. The answer has the same shape when there was no run at all.
export async function check(input, { chrome = findChrome(), limit = LIMIT } = {}) {
  const none = (end, headline) => ({ end, exit: 3, package: input.pkg, releases: null, headline, lines: [], bug: null, answers: [], couldNotRun: [], next: null, link: null })
  if (!chrome) return none('chrome', STOP.noChrome)
  const server = await serve(0)
  let browser, stop
  const stopped = new Promise((_, fail) => { stop = why => fail(Object.assign(Error(why), { why })) })
  const timer = setTimeout(() => stop('timeout'), limit), interrupt = () => stop('stopped')
  for (const signal of SIGNALS) process.on(signal, interrupt)
  try {
    browser = openChrome(chrome)
    const work = browser.page(`http://127.0.0.1:${server.address().port}/`).then(page => page.evaluate(inPage, input))
    return await Promise.race([work, stopped])
  } catch (e) {
    // A Ctrl C in a terminal reaches Chrome too, and its exit can arrive first.
    const why = await Promise.race([stopped.catch(s => s.why), new Promise(done => setImmediate(done))])
    if (why) return none(why, STOP[why])
    return e.chrome ? none('chrome', STOP[e.chrome]) : none('error', STOP.failed(e.message.split('\n')[0]))
  } finally {
    clearTimeout(timer)
    await browser?.close()
    server.closeAllConnections()
    server.close()
    for (const signal of SIGNALS) process.off(signal, interrupt)
  }
}
