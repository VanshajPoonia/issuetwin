import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// File names such as package-lock.json are names, not prose.
const prose = s => s.replace(/\S+\.(?:json|yaml|lock)\b/g, '')
const plain = (s, where) => {
  assert.doesNotMatch(s, /—|–/, `dash in ${where}: ${s}`)
  assert.doesNotMatch(prose(s), /\p{L}-\p{L}/u, `hyphen word in ${where}: ${s}`)
}

test('the page text has no dash and no hyphen word', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  for (const line of html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, '\n').split('\n')) plain(line, 'index.html')
})
