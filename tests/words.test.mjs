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

test('the page names every module up front, so they load side by side', () => {
  const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')
  const found = new Set()
  const follow = name => {
    if (found.has(name)) return
    found.add(name)
    for (const [, next] of read(`js/${name}`).matchAll(/^(?:import|export)\b[^'"]*['"]\.\/([\w-]+\.js)['"]/gm)) follow(next)
  }
  follow('app.js')
  found.delete('app.js')
  const named = [...read('index.html').matchAll(/<link rel="modulepreload" href="js\/([\w-]+\.js)">/g)].map(m => m[1])
  assert.deepEqual(named, [...found].sort())
})

test('the README has no dash and no hyphen word outside its code', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  for (const line of readme.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '').replace(/https?:\S+/g, '').split('\n')) plain(line.replace(/^\s*- /, ''), 'README.md')
})

test('llms.txt is short, plain and its links open', async () => {
  const llms = readFileSync(new URL('../llms.txt', import.meta.url), 'utf8')
  assert.ok(llms.trimEnd().split('\n').length <= 40)
  assert.match(llms, /^ {4}npx --yes issuetwin /m)
  for (const line of llms.replace(/^    .*$/gm, '').replace(/`[^`]*`/g, '').replace(/https?:\S+/g, '').split('\n')) plain(line.replace(/^\s*- /, ''), 'llms.txt')
  const { readLink } = await import('../js/link.js')
  const links = [...llms.matchAll(/https:\/\/issuetwin\.pages\.dev\/(#see=\S+)/g)].map(m => m[1].replace('OWNER/REPO/NUMBER', 'a/b/1'))
  assert.equal(links.length, 3)
  for (const link of links) assert.equal(readLink(link).problem, undefined, link)
})

const words = await import('../js/words.js')

// Every string literal in words.js is something a person may read.
test('words.js has no dash and no hyphen word', () => {
  const source = readFileSync(new URL('../js/words.js', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/^import .*$/gm, '')
  for (const [, quote, text] of source.matchAll(/(['"`])((?:\\.|(?!\1).)*)\1/g)) plain(text.replace(/\$\{[^}]*\}/g, ''), `words.js ${quote}`)
})

const command = await import('../tools/say.mjs')

test('what the command says has no dash and no hyphen word', () => {
  const texts = [command.USAGE, command.NO_FILE('bug.js'), command.TOO_BIG, ...Object.values({ ...command.STOP, ...command.ACTION }).map(s => typeof s === 'function' ? s('x', 2) : s)]
  for (const line of texts.join('\n').split('\n')) plain(line, 'say.mjs')
})

const rows = (s, extra = {}) => [...s].map((c, i) => ({ v: `4.${i}.0`, date: `2016-0${i + 1}-15T00:00:00Z`, state: { o: 'ok', b: 'bug', n: 'none', w: 'wait' }[c], why: '', ...extra }))
const say = (s, options = {}) => words.lifeWords({ groups: [{ major: 4, rows: rows(s) }], newest: 4, left: 0, want: 'true', seconds: '2.1', ...options })

test('headlines', () => {
  const head = s => say(s).headline
  assert.equal(head('obbo'), 'Born in 4.1.0. Gone in 4.3.0.')
  assert.equal(head('bbo'), 'First seen in 4.0.0. Gone in 4.2.0.')
  assert.equal(head('bno'), 'First seen in 4.0.0. Gone by 4.2.0.')
  assert.equal(head('obonb'), 'Born in 4.1.0. Gone in 4.2.0. Back by 4.4.0. Still alive.')
  assert.equal(head('obob'), 'Born in 4.1.0. Gone in 4.2.0. Back in 4.3.0. Still alive.')
  assert.equal(head('obn'), 'Born in 4.1.0. Last seen in 4.1.0. Newer releases could not run.')
  assert.equal(head('obobob'), 'Born in 4.1.0. Gone in 4.2.0. Back in 4.3.0. Gone in 4.4.0. Back in 4.5.0. Still alive.')
  assert.equal(head('obobobo'), 'It comes and goes. 3 times in 7 releases.')
  assert.equal(head('ooo'), 'Healthy in every 4.x release.')
  assert.equal(head('oon'), 'Healthy in all 2 releases that could run.')
  assert.equal(head('on'), 'Healthy in the 1 release that could run.')
  assert.equal(head('nnn'), "This could not run in any release. So we don't know.")
  assert.equal(say('ob', { newest: 5 }).headline, 'Born in 4.1.0. Still alive in the newest 4.x.')
})

test('facts', () => {
  assert.deepEqual(say('obbo').facts, ['15 February 2016 to 15 April 2016. It lived for 2 months.', '4 releases of 4.x checked in 2.1 seconds. 2 with the bug, 2 healthy, 0 could not run.'])
  assert.equal(say('ob').facts[0], 'Since 15 February 2016.')
  assert.equal(say('bbo').facts[0], '15 January 2016 to 15 March 2016. It lived for 2 months.')
  assert.equal(say('bno').facts[0], '15 January 2016 to 15 March 2016.', 'gone by: no length')
  assert.equal(say('obn').facts.length, 1)
  assert.equal(say('obno').facts[0], '15 February 2016 to 15 April 2016.', 'born and gone by: no length')
  assert.equal(say('obonbo').facts.length, 1, 'two lives that are over get no dates')
  assert.equal(say('obob').facts[0], 'Since 15 April 2016.')
  assert.equal(say('ooo').facts.length, 1)
  assert.match(say('obn').facts[0], /^3 releases/)
  const long = rows('obbo')
  long[1].date = '2016-01-29T00:00:00Z'
  long[3].date = '2020-07-08T00:00:00Z'
  assert.match(say('', { groups: [{ major: 4, rows: long }] }).facts[0], /^29 January 2016 to 8 July 2020\. It lived for 4 years and 5 months\.$/)
})

test('notes', () => {
  assert.deepEqual(say('obbo').notes, [])
  assert.deepEqual(say('bno').notes, [words.NOTE.by])
  assert.deepEqual(say('obob').notes, [words.NOTE.again])
  assert.deepEqual(say('oo', { left: 5 }).notes, ['5 test releases were left out.'])
  assert.deepEqual(say('oo', { left: 1 }).notes, ['1 test release was left out.'])
  const back = rows('obbo')
  back[2].date = '2015-01-01T00:00:00Z'
  const found = say('', { groups: [{ major: 4, rows: back }] })
  assert.deepEqual(found.notes, [words.NOTE.order])
  assert.doesNotMatch(found.facts[0], /lived/)
  const threw = rows('on')
  threw[1].threw = 'package'
  assert.deepEqual(say('', { groups: [{ major: 4, rows: threw }] }).notes, [words.NOTE.threw])
  assert.deepEqual(say('', { groups: [{ major: 4, rows: threw }], want: 'runs' }).notes, [])
})

test('all releases give one story for each major', () => {
  const found = words.lifeWords({ groups: [{ major: 0, rows: rows('bbo') }, { major: 1, rows: rows('ob') }], newest: 1, left: 0, want: 'true', seconds: '1.0' })
  assert.equal(found.headline, 'Alive in 1 of 2 major versions.')
  assert.deepEqual(found.lines, ['0.x: First seen in 4.0.0. Gone in 4.2.0.', '1.x: Born in 4.1.0. Still alive.'])
  assert.deepEqual(found.facts, ['5 releases checked in 1.0 seconds. 3 with the bug, 2 healthy, 0 could not run.'])
})

test('the other sentences', () => {
  assert.equal(words.progress(31, 56), '31 of 56 releases')
  assert.equal(words.many(200), '')
  assert.equal(words.many(312), '312 releases. This can take a few minutes.')
  assert.equal(words.couldNot(2), '2 could not run')
  assert.equal(words.partial('paused', 'network', 31, 56), 'The connection stopped after 31 of 56 releases. What you see is only that part.')
  assert.equal(words.partial('paused', 'busy', 31, 56), 'jsDelivr asks us to slow down. We stopped after 31 of 56 releases.')
  assert.equal(words.partial('stopped', null, 31, 56), 'Stopped after 31 of 56 releases. What you see is only that part.')
  assert.equal(words.partial('paused', null, 31, 56), 'Stopped after 31 of 56 releases. What you see is only that part.')
  assert.equal(words.partial('paused', 'noBox', 0, 56), "The closed box did not open, so nothing was run. Try again.")
  assert.equal(words.typo('SyntaxError: Unexpected token'), 'Your code has a typo: Unexpected token. We can run plain JavaScript only.')
  assert.equal(words.refusal({ problem: 'other', what: 'x' }), 'This code also needs x. We can run one package at a time.')
  assert.equal(words.refusal({ problem: 'part', what: 'x/y' }), "We can't load x/y. Check how it is written.")
  assert.equal(words.ERROR.unknown('x'), 'npm does not know “x”.')
  assert.equal(words.jarText({ v: '4.17.16', state: 'bug' }), '4.17.16, the bug is alive')
  assert.equal(words.jarText({ v: '1.0.0', state: 'ok', deprecated: true }), '1.0.0, healthy, deprecated')
  for (const text of Object.values(words.ERROR)) plain(text('x'), 'errors')
})

const outs = (list, major = 1) => ({ major, rows: list.map((out, i) => ({ v: `${major}.${i}.0`, date: `2016-0${i + 1}-15T00:00:00Z`, out, state: out === null ? 'none' : 'ran' })) })
const changed = (list, options = {}) => words.changeWords({ groups: [outs(list)], left: 0, seconds: '1.0', ...options })

test('where it changed', () => {
  assert.equal(changed(['a', 'b', 'a', 'b']).headline, 'The answer changed 3 times.')
  assert.equal(changed(['a', 'b']).headline, 'The answer changed once.')
  assert.equal(changed(['a', null, 'a']).headline, 'Same answer in every release that could run.')
  assert.equal(changed(['Stopped: x', 'Stopped: x']).headline, 'Your code stops with the same error in every release that could run.')
  assert.equal(changed([null]).headline, "This could not run in any release. So we don't know.")
  const found = changed(['a', 'a', null, 'b', 'a'])
  assert.deepEqual(found.parts[0].map(p => [p.title, p.between]), [['A. 1.0.0 to 1.1.0, 2 releases', ''], ['B. 1.3.0, 1 release', 'Changed somewhere between 1.1.0 and 1.3.0.'], ['A. 1.4.0, 1 release', '']])
  assert.deepEqual(found.letters, ['A', 'A', '', 'B', 'A'])
  assert.deepEqual(found.facts, ['5 releases of 1.x checked in 1.0 seconds. 1 could not run.'])
  assert.deepEqual(changed(['a'], { left: 2 }).notes, ['2 test releases were left out.'])
  assert.deepEqual([words.letter(0), words.letter(25), words.letter(26)], ['A', 'Z', '27'])
})

test('where it changed, across majors', () => {
  const all = groups => words.changeWords({ groups, left: 0, seconds: '1.0' })
  const two = all([outs(['a', 'b'], 1), outs(['b', 'b'], 2)])
  assert.equal(two.headline, 'The answer changed once.')
  assert.deepEqual(two.lines, ['1.x: The answer changed once.', '2.x: Same answer in every release that could run.'])
  assert.deepEqual(two.letters, ['A', 'B', 'B', 'B'])
  assert.equal(all([outs(['a'], 1), outs(['b'], 2)]).headline, 'Same answer inside each major version.')
  assert.equal(all([outs(['a'], 1), outs(['a'], 2)]).headline, 'Same answer in every release that could run.')
})

const line = s => ({ rows: [...s].map((c, i) => ({ v: `1.${i}.0`, state: { o: 'ok', b: 'bug', n: 'none', w: 'wait' }[c] })) })
const updated = (lines, options = {}) => words.updateWords({ lines: lines.map(line), ran: 3, left: 0, seconds: '1.0', ...options })

test('update lines and headlines', () => {
  const found = updated(['owo', 'oob', 'onb', 'bob', 'boo', 'bnno', 'nob', 'oon'])
  assert.deepEqual(found.lines, ['Still true.', 'Breaks in 1.2.0.', 'Breaks between 1.0.0 and 1.2.0.', 'Was already false and still is.', 'Was false. True in 1.1.0.', 'Was false. True by 1.3.0.', "Could not run on 1.0.0. We don't know.", "Could not run on 1.2.0. We don't know."])
  assert.equal(found.headline, 'This update breaks 2 of your 8 lines.')
  const head = (...lines) => updated(lines).headline
  assert.equal(head('ob'), 'This update breaks your line.')
  assert.equal(head('oo'), 'Your line stays true. We checked only this one.')
  assert.equal(head('bob'), 'Your line was already false on your version.')
  assert.equal(head('no'), "We can't say. Your line could not run.")
  assert.equal(head('oob', 'owo', 'owo'), 'This update breaks 1 of your 3 lines.')
  assert.equal(head('owo', 'oo', 'oo'), 'All 3 lines stay true. We checked only these.')
  assert.equal(head('ob', 'no', 'bb'), 'This update breaks 1 of your 3 lines.')
  assert.equal(head('no', 'on', 'bb'), "We can't say. 2 of your 3 lines could not run.")
  assert.equal(head('oo', 'bb', 'bo'), '1 of your 3 lines was false before and still is.')
  assert.equal(head('bb', 'bb'), '2 of your 2 lines were false before and still are.')
  assert.equal(head('bo'), 'This update makes your line true.')
  assert.equal(head('bo', 'oo', 'oo'), 'Nothing breaks. 1 of your 3 lines becomes true.')
  assert.equal(head('bo', 'bo', 'oo'), 'Nothing breaks. 2 of your 3 lines become true.')
  assert.deepEqual(updated(['oo'], { left: 2 }).notes, ['2 test releases were left out.'])
  assert.deepEqual(updated(['oo']).facts, ['3 releases checked in 1.0 seconds.'])
  assert.equal(words.UPDATE.missing('9.9.9'), 'npm has no 9.9.9 of this package.')
  assert.equal(words.UPDATE.lower, 'The new version must be higher than yours.')
  assert.equal(words.UPDATE.remove(2), 'Remove line 2')
})

test('the copy text', () => {
  assert.equal(words.fence('a', 'js'), '```js\na\n```')
  assert.equal(words.fence('a ```` b'), '`````\na ```` b\n`````')
  const run = words.runOn('Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/143.0.0.0 Safari/537.36', 'Europe/Rome', new Date(2026, 11, 31, 12))
  assert.equal(run, 'Run in Chrome 143, time zone Europe/Rome, 31 December 2026.')
  assert.match(words.runOn('Gecko/20100101 Firefox/130.0', 'UTC', new Date(2026, 0, 2)), /^Run in Firefox 130,/)
  assert.match(words.runOn('Version/18.1 Safari/605.1', 'UTC', new Date(2026, 0, 2)), /^Run in Safari 18,/)
  const text = words.issueText({ headline: 'H.', facts: ['F.'], notes: ['N.'], code: 'm()', run, link: null })
  assert.equal(text, `**H.**\n\nF.\n\nN.\n\n\`\`\`js\nm()\n\`\`\`\n\n${run}`)
  assert.ok(words.issueText({ headline: 'H.', facts: [], notes: [], code: 'm()', run, link: 'https://x/#a' }).endsWith('https://x/#a'))
  assert.equal(words.more(72), 'and 72 more')
  assert.equal(words.lineNumber(0, 'Still true.'), 'Line 1: Still true.')
  assert.equal(words.LINK.bad, 'This link is broken.')
})

const hit = (state, id = 'a') => ({ state, entry: { id } })

test('the known bug sentences never say a project is clear', () => {
  assert.equal(words.knownWords([hit('lives')]), '1 known bug lives in your project.')
  assert.equal(words.knownWords([hit('lives'), hit('lives'), hit('lives', 'b')]), '2 known bugs live in your project.')
  assert.equal(words.knownWords([hit('mayLive'), hit('healthy', 'b')]), '1 known bug may live in your project.')
  assert.equal(words.knownWords([hit('notChecked')]), "We can't say for 1 known bug. Read what we found.")
  assert.equal(words.knownWords([hit('healthy')]), '')
  assert.equal(words.knownWords([]), '')
  assert.equal(words.rowBugs([hit('lives')]), '1 known bug')
  assert.equal(words.rowBugs([hit('mayLive')]), '1 known bug may be in it.')
  assert.equal(words.rowBugs([hit('unknown'), hit('listed', 'b')]), "We can't say for 2 known bugs.")
  assert.equal(words.rowBugs([hit('healthy')]), '')
  for (const text of [...Object.values(words.PROJECT.states), words.PROJECT.noList, words.PROJECT.checkedOn('2026-12-31')]) plain(text, 'project')
  assert.equal(words.PROJECT.checkedOn('2026-12-31'), 'Checked on 31 December 2026')
})

const pack = (state, extra = {}) => ({ dep: { name: 'zod', range: '^3.22.4', version: '3.22.4' }, have: '3.22.4', want: '4.1.5', state, why: ['', ''], gone: [], ...extra })
const ranged = { dep: { name: 'zod', range: '^3.22.4', version: '' } }

test('one row, one sentence', () => {
  const said = (state, extra) => words.rowSaid(pack(state, extra))
  assert.equal(said('gone', { gone: ['a', 'b'] }), 'zod, 3.22.4 to 4.1.5. 2 names are gone.')
  assert.equal(said('gone', { gone: ['a'], ...ranged }), 'zod, from 3.22.4 to 4.1.5. 1 name is gone.')
  assert.equal(said('same'), 'zod, 3.22.4 to 4.1.5. Nothing is gone.')
  assert.equal(said('newest', ranged), 'zod, from 3.22.4. You have the newest one.')
  assert.equal(said('wait'), 'zod, not checked yet.')
  const none = words.REASON.noBrowser
  assert.equal(said('stuck', { why: [none, none] }), "zod, 3.22.4 to 4.1.5. Could not run in a browser. We don't know what is gone.")
  assert.equal(said('stuck', { why: ['', none] }), "zod, 3.22.4 to 4.1.5. Could not compare. 4.1.5: no browser build. We don't know what is gone.")
  assert.equal(said('stuck', { why: [words.REASON.gone, words.REASON.slow] }), "zod, 3.22.4 to 4.1.5. Could not compare. 3.22.4: taken off npm. 4.1.5: not finished in 2 seconds. We don't know what is gone.")
  assert.equal(said('bare'), 'zod, 3.22.4 to 4.1.5. It gives out no names, so there is nothing to compare.')
  assert.equal(said('unfit', ranged), 'zod. npm has no finished release that fits ^3.22.4.')
  assert.equal(said('missing'), 'zod. npm has no 3.22.4 of it.')
  assert.equal(said('npm', { why: 'unknown' }), 'zod. npm does not know it.')
  for (const code of Object.keys(words.ERROR)) assert.match(said('npm', { why: code }), /^zod\. \p{Lu}.*\.$|^zod\. npm .*\.$/u, code)
})

const many = list => words.packagesSaid(list.map(state => pack(state)))

test('the summary claims only what ran', () => {
  assert.deepEqual(many(['gone', 'gone', 'gone', ...Array(7).fill('same'), 'stuck', 'stuck']), { headline: '3 of 12 packages lose names. 7 lose nothing. 2 could not run.', facts: [] })
  assert.equal(many(['gone', 'same', 'newest', 'newest', 'npm', 'unfit', 'missing', 'bare']).headline, '1 of 8 packages loses names. 1 loses nothing. 2 have the newest release already. We can\'t say for 4.')
  assert.equal(many(['same']).headline, '0 of 1 package loses names. 1 loses nothing.')
  assert.equal(many(['stuck', 'newest']).headline, '1 has the newest release already. 1 could not run.')
  assert.equal(many(['same', 'ahead']).headline, "1 loses nothing. We can't say for 1.")
  assert.equal(many(['same', 'newest']).headline, '0 of 2 packages lose names. 1 loses nothing. 1 has the newest release already.')
  assert.deepEqual(many(['gone', 'same', 'same', 'wait', 'wait']), { headline: '3 of 5 checked.', facts: ['1 loses names. 2 lose nothing.'] })
  assert.deepEqual(many(['wait', 'wait']), { headline: '0 of 2 checked.', facts: [] })
})

test('what your own code uses', () => {
  const said = extra => words.usedSaid({ pkg: 'zod', hits: [], whole: false, imported: true, ...extra })
  assert.equal(said({ hits: ['ZodEffects', 'late'] }), 'Your code uses 2 of them: ZodEffects, late.')
  assert.equal(said({ hits: ['late'], whole: true }), 'Your code uses 1 of them: late. It also takes all of zod at once, so there can be more.')
  assert.equal(said({ whole: true }), "Your code takes all of zod at once, so we can't see which names it uses.")
  assert.equal(said({}), 'Your import lines name none of them.')
  assert.equal(said({ imported: false }), '')
})

test('a release still waiting allows no claim about every release', () => {
  assert.equal(say('ooww').headline, 'Stopped after 2 of 4 releases. What you see is only that part.')
  assert.deepEqual(say('ooww').facts, [])
  assert.equal(changed(['a', 'a']).headline, 'Same answer in every release that could run.')
  const waiting = outs(['a', 'a', null])
  waiting.rows[2].state = 'wait'
  assert.equal(words.changeWords({ groups: [waiting], left: 0, seconds: '1' }).headline, 'Stopped after 2 of 3 releases. What you see is only that part.')
})

test('a typo with no message does not crash', () => {
  assert.equal(words.typo(undefined), 'Your code has a typo. We can run plain JavaScript only.')
  assert.equal(words.typo(''), 'Your code has a typo. We can run plain JavaScript only.')
})

test('a missing date gives no date line', () => {
  for (const at of [1, 3]) {
    const found = rows('obbo')
    found[at].date = null
    assert.equal(say('', { groups: [{ major: 4, rows: found }] }).facts.length, 1, `no date at ${at}`)
  }
})

const majors = (...list) => words.lifeWords({ groups: list.map((s, major) => ({ major, rows: rows(s) })), newest: list.length - 1, left: 0, want: 'true', seconds: '1' }).headline

test('several majors count only the ones with a known end', () => {
  assert.equal(majors('bbo', 'ob'), 'Alive in 1 of 2 major versions.')
  assert.equal(majors('nn', 'nnn'), "We can't say for 2 of 2 major versions.")
  assert.equal(majors('obn', 'bbn'), "We can't say for 2 of 2 major versions.")
  assert.equal(majors('bo', 'obo'), 'Gone from both major versions that had it.')
  assert.equal(majors('bo', 'obo', 'bo', 'oo'), 'Gone from all 3 major versions that had it.')
  assert.equal(majors('oo', 'o'), 'No bug seen in 2 major versions.')
  assert.equal(majors('bo', 'nn'), "We can't say for 1 of 2 major versions.")
  assert.equal(majors('ob', 'nn'), "Alive in 1 of 1 major version. We can't say for 1 more.")
  assert.equal(majors('ob', 'oo', 'obn'), "Alive in 1 of 2 major versions. We can't say for 1 more.")
})

test('a long output says so in the copy text too', () => {
  const two = outs(['a', 'a'])
  two.rows[1] = { ...two.rows[1], cut: true, hash: '2' }
  const found = words.changeWords({ groups: [two], left: 0, seconds: '1' })
  assert.deepEqual(found.letters, ['A', 'B'])
  assert.deepEqual(found.parts[0].map(p => p.cut), [false, true])
  const text = words.issueText({ headline: 'H.', parts: found.parts[0], facts: [], notes: [], code: 'm()', run: 'R.', link: null })
  assert.equal(text.split(words.CUT).length, 2)
})

test('a file we cannot read and an import in a line', () => {
  for (const text of [words.PACKAGES.close, words.PACKAGES.main, words.PACKAGES.from, words.PACKAGES.see, words.PACKAGES.manifest, ...Object.values(words.PACKAGES.stopped)]) {
    plain(text, 'packages')
    assert.doesNotMatch(text, /\bsafe\b/i)
  }
  assert.equal(words.PROJECT.problems.unknown, "We can't read this file yet. We can read package.json, package-lock.json, yarn.lock and pnpm-lock.yaml.")
  assert.equal(words.refusal({ problem: 'line' }), 'Leave the import out. The package is already there as m.')
})

test('the first visitor words', () => {
  assert.deepEqual(words.EMPTY, { line: 'Fill in the package and the line first.', code: 'Paste your code first.', pkg: 'Type the name of the package. We found no import in your code.', have: 'Fill in the version you have first.' })
  assert.equal(words.UPDATE.newest, 'You already have the newest one.')
  assert.equal(words.PROJECT.states.healthy, 'This bug is not in it.')
  assert.equal(words.PACKAGES.close, 'A name that stays can still behave in another way. Only running your own code shows that.')
})

test('what is said when the second run did not finish', () => {
  assert.equal(words.unsure('stopped', null, 5, 5), 'Stopped while we ran it again to be sure. So we claim nothing yet.')
  assert.equal(words.unsure('paused', 'network', 5, 5), 'The connection stopped while we ran it again to be sure. So we claim nothing yet.')
  assert.equal(words.unsure('paused', 'busy', 5, 5), 'jsDelivr asked us to slow down while we ran it again to be sure. So we claim nothing yet.')
  assert.equal(words.AGAIN.slow, "We can't say. A release was too slow the second time.")
})

test('one answer we cannot see into proves nothing', () => {
  const hidden = list => { const g = outs(list); g.rows[0].unseen = true; return g }
  const cannot = "We can't say. We can't see inside this value."
  const same = words.changeWords({ groups: [hidden(['a', 'a'])], left: 0, seconds: '1' })
  assert.equal(same.headline, cannot)
  assert.deepEqual(same.notes, ['Print the part you want to compare.'])
  assert.deepEqual(same.letters, ['', ''])
  assert.deepEqual(same.parts[0].map(p => [p.title, p.out]), [['', 'a']])
  assert.equal(words.changeWords({ groups: [hidden(['Stopped: x', 'Stopped: x'])], left: 0, seconds: '1' }).headline, cannot)
  assert.equal(words.changeWords({ groups: [hidden(['a']), outs(['b'], 2)], left: 0, seconds: '1' }).headline, cannot, 'same inside each major is a claim too')
  const differ = words.changeWords({ groups: [hidden(['a', 'b'])], left: 0, seconds: '1' })
  assert.equal(differ.headline, 'The answer changed once.')
  assert.deepEqual(differ.notes, ['Print the part you want to compare.'])
  assert.deepEqual(differ.letters, ['A', 'B'])
  const two = words.changeWords({ groups: [hidden(['a', 'a']), outs(['a', 'b'], 2)], left: 0, seconds: '1' })
  assert.deepEqual(two.lines, [`1.x: ${cannot}`, '2.x: The answer changed once.'])
})
