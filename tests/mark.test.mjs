import { test } from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { MARK } from '../js/mark.js'
import { readLink } from '../js/link.js'

const SITE = 'https://issuetwin.pages.dev/'

// Runs the bookmark as a browser would, on a page that stands in for the one somebody reads.
function press({ selected = '', host = 'github.com', path = '/' } = {}) {
  let opened
  const value = vm.runInNewContext(decodeURIComponent(MARK.slice('javascript:'.length)), {
    URLSearchParams, location: { hostname: host, pathname: path }, getSelection: () => ({ toString: () => selected }), open: (...args) => { opened = args }
  })
  // Anything but undefined would replace the page with it.
  assert.equal(value, undefined)
  return opened ?? []
}
const ISSUE = { path: '/colinhacks/zod/issues/91' }

test('the selected code goes along and nothing else of the page', () => {
  const code = "import x from 'y'\n\tx('a+b & c#d=%20') // é"
  const [url, target, features] = press({ selected: `  ${code}\n`, ...ISSUE })
  assert.deepEqual([target, features], ['_blank', 'noreferrer'])
  assert.ok(url.startsWith(`${SITE}#see=life&text=`), url)
  assert.deepEqual(readLink(new URL(url).hash), { see: 'life', text: code })
})

test('without a selection the address of the issue goes along', () => {
  for (const selected of ['', '  \n ']) assert.equal(press({ selected, ...ISSUE })[0], `${SITE}#see=life&issue=colinhacks/zod/91`)
})

test('a selection too long for a link opens the issue form, or the plain page', () => {
  const selected = 'x'.repeat(6000)
  assert.equal(press({ selected, ...ISSUE })[0], `${SITE}#see=life&issue=colinhacks/zod/91`)
  assert.equal(press({ selected })[0], SITE)
  const fits = press({ selected: 'x'.repeat(5900) })[0]
  assert.ok(fits.length <= 6000 && fits.includes('text=x'), String(fits.length))
})

test('another host with the same kind of address is not an issue of GitHub', () => {
  assert.equal(press({ host: 'codeberg.org', ...ISSUE })[0], SITE)
  assert.equal(press({ path: '/colinhacks/zod/pull/91' })[0], SITE)
})

test('it is one line that a browser does not change before it runs', () => {
  assert.ok(MARK.startsWith('javascript:'))
  assert.doesNotMatch(MARK, /[%\n]/)
})
