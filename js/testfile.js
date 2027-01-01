// A test for node:test from code that says true or false. Nothing here runs it.
import { IMPORT } from './imports.js'
import { packages } from './paste.js'
import { TEST } from './words.js'

// The last line must be one whole expression, else there is nothing safe to assert.
const NOT_ALONE = /^(?:[\s.)\]}?:&|+\-*/=,<>]|(?:const|let|var|if|else|for|while|do|switch|return|throw|try|function|class|import|export)\b|console\.)/
const GOES_ON = /[=&|+\-*/?:,.([<>!]$/
const NOTHING_SAID = /^\s*(?:\/\/.*)?$/

// The line without its comment and the semicolon at its end. null when it is not one whole statement.
function statement(line) {
  let quote = '', depth = 0, end = line.length
  for (let i = 0; i < end; i++) {
    const c = line[i]
    if (quote) {
      if (c === '\\') i++
      else if (c === quote) quote = ''
    } else if ('\'"`'.includes(c)) quote = c
    else if ('([{'.includes(c)) depth++
    else if (')]}'.includes(c)) depth--
    else if (c === '/' && line[i + 1] === '/') { if (line[i - 1] === '\\') return null; end = i }
    else if (c === ';' && !depth && !NOTHING_SAID.test(line.slice(i + 1))) return null
  }
  return depth || quote ? null : line.slice(0, end).replace(/[;\s]+$/, '')
}

// null when the code has no import of the package or its last line does not stand alone.
export function testFile({ pkg, source, good, bad }) {
  const imports = source.match(IMPORT) ?? []
  // require has no place in this file, and the names of our own two imports must be free.
  if (!packages(source).includes(pkg) || !imports.length || /\brequire\s*\(|\bconsole\s*\./.test(source) || imports.some(i => /\b(?:test|assert)\b/.test(i.split(/['"]/)[0]))) return null
  const rest = source.replace(IMPORT, '').replace(/^([ \t]*)export\s+(?:default\s+)?/gm, '$1').split('\n')
  while (rest.length && NOTHING_SAID.test(rest.at(-1))) rest.pop()
  const line = rest.pop() ?? '', last = !NOT_ALONE.test(line) && statement(line)
  const before = rest.findLast(l => !NOTHING_SAID.test(l))?.trimEnd() ?? ''
  if (!last || (!before.endsWith('*/') && GOES_ON.test(statement(before) ?? before))) return null

  const body = [rest.join('\n').replace(/^\s*\n|\s+$/g, ''), `assert.equal(await (${last}), true)`].filter(Boolean).join('\n')
  // Spaces in front would change a text that runs over several lines.
  const indented = body.includes('`') ? body : body.replace(/^(?=.)/gm, '  ')
  return [
    TEST(good, bad), "import test from 'node:test'", "import assert from 'node:assert/strict'", ...imports.map(i => i.trim()), '',
    `test('${pkg}', async () => {`, indented, '})', ''
  ].filter((part, i) => i > 0 || part).join('\n')
}
