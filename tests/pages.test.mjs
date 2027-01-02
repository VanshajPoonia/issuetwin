import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pages, pictures, writePages } from '../tools/pages.mjs'
import { lifeWords } from '../js/words.js'

const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')
const index = read('index.html'), checked = JSON.parse(read('bugs/checked.json'))
const month = i => new Date(Date.UTC(2015, i, 15)).toISOString().replace('.000Z', 'Z')

// lines: { major: states } with o healthy, b the bug and n could not run. One release a month.
function made(id, lines, extra = {}) {
  const releases = {}, dates = {}
  let i = 0
  for (const [major, states] of Object.entries(lines)) {
    for (const [minor, s] of [...states].entries()) {
      releases[`${major}.${minor}.0`] = { o: 'ok', b: 'bug', n: 'none' }[s]
      dates[`${major}.${minor}.0`] = month(i++)
    }
  }
  return { id, pkg: 'jar', title: `The ${id} title`, want: 'true', line: 'm()', source: 'https://example.org/', reportFixed: {}, checkedOn: '2027-01-02', releases, dates, ...extra }
}

const decode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
const words = html => decode(html.replace(/<(header|footer|head)[\s\S]*?<\/\1>/g, '').replace(/<[^>]*>/g, '\n')).split('\n').map(l => l.trim()).filter(Boolean)
const main = html => words(html).join('\n')
const page = (bug, all = [bug]) => pages(all, index).get(`bugs/${bug.id}/index.html`)
const meta = (html, name) => decode(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)">`).exec(html)[1])
const run = (html) => decode(/<a class="go" href="([^"]*)"/.exec(html)[1])

const REAL = {
  'lodash-zipobjectdeep': ['First seen in 4.1.0. Gone in 4.17.17.', 'The newest 4.x is', 'releases before 4.17.19'],
  'minimist-proto': ['Gone from both major versions that had it.', '0.x: First seen in 0.0.0. Gone in 0.2.1.', '1.x: First seen in 1.0.0. Gone in 1.2.2.', 'releases before 1.2.3'],
  'dayjs-plain-date': ['Born in 1.5.20. Gone in 1.5.21.', 'It is gone since 1.5.21. The newest 1.x is']
}

test('each checked bug says what the tool says', () => {
  for (const bug of checked) {
    const said = main(page(bug, checked))
    for (const line of [bug.title, bug.about, bug.pkg, bug.line, ...REAL[bug.id] ?? []]) assert.ok(said.includes(line), `${bug.id}: ${line}\n${said}`)
    if (REAL[bug.id]) assert.match(said, /It lived for (at least )?(\d|less than)/)
    assert.match(said, /Checked on \d+ [A-Z][a-z]+ \d{4}/)
    assert.ok(page(bug, checked).includes(`href="${bug.source}"`))
    if (bug.offNpm) continue
    assert.match(run(page(bug, checked)), new RegExp(`^/#see=life&way=true&pkg=${bug.pkg}&major=(\\d+|all)&want=${bug.want}&code=`))
    assert.equal(new URLSearchParams(run(page(bug, checked)).slice(2)).get('code'), bug.line)
  }
})

test('the headline and the lines are the ones of words.js', () => {
  const bug = made('two', { 0: 'obbo', 1: 'oobbb' })
  const rows = major => Object.keys(bug.releases).filter(v => v.startsWith(major)).map(v => ({ v, date: bug.dates[v], state: bug.releases[v] }))
  const tool = lifeWords({ groups: [{ major: 0, rows: rows('0') }, { major: 1, rows: rows('1') }], newest: 1, left: 0, want: 'true', seconds: 0 })
  const said = main(page(bug))
  for (const line of [tool.headline, ...tool.lines]) assert.ok(said.includes(line), `${line}\n${said}`)
})

test('major versions that never had the bug stand back, in the list and on the page', () => {
  const bug = made('first', { 0: 'obo', 1: 'oo', 2: 'oo' }), all = pages([bug], index)
  const list = main(all.get('bugs/index.html')), own = all.get('bugs/first/index.html')
  assert.doesNotMatch(list, /1\.x|2\.x/)
  assert.ok(own.indexOf('0.x:') < own.indexOf('<details class="rest"><summary>See the 2 other major versions</summary>'))
  assert.equal(new URLSearchParams(run(own).slice(2)).get('major'), '0')
  assert.equal(new URLSearchParams(run(page(made('two', { 0: 'obo', 1: 'obo' }))).slice(2)).get('major'), 'all')
  assert.ok(own.indexOf('<details class="rest">') < own.indexOf('1.x: Healthy in every 1.x release.'))
})

test('the list in the site leaves the dates out', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'issuetwin-'))
  try {
    await writePages(dir, [made('jar', { 1: 'ob' })], index)
    const [bug] = JSON.parse(readFileSync(join(dir, 'bugs', 'checked.json'), 'utf8'))
    assert.deepEqual([bug.dates, bug.releases], [undefined, { '1.0.0': 'ok', '1.1.0': 'bug' }])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('two bugs with one id stop the build and nothing is written', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'issuetwin-'))
  try {
    await assert.rejects(writePages(dir, [made('jar', { 1: 'ob' }), made('jar', { 1: 'obo' })], index), /two bugs have the id jar/)
    assert.deepEqual(readdirSync(dir), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('an id that is not a safe path stops the build', () => {
  for (const id of ['../x', 'a/b', 'A', 'a b', '.', '..', '', '-a', 'a.json', '__proto__', 'x'.repeat(81), undefined]) {
    assert.throws(() => pages([{ ...made('a', { 1: 'ob' }), id }], index), /not a safe id/, String(id))
  }
})

test('a source that is not an https address or a bug no release has stops the build', () => {
  assert.throws(() => pages([made('a', { 1: 'ob' }, { source: 'javascript:alert(1)' })], index), /https/)
  assert.throws(() => pages([made('a', { 1: 'oo' })], index), /no release with the bug/)
})

test('a title with markup stays text', () => {
  const title = `</title><script>alert("'&")</script>`
  const bug = made('odd', { 1: 'obo' }, { title, line: '</pre><img src=x onerror=alert(1)>', source: 'https://example.org/"><script>' })
  for (const [path, html] of pages([bug], index)) {
    assert.doesNotMatch(html, /<script|<img src=x|onerror=alert\(1\)>/, path)
  }
  const html = page(bug)
  assert.equal(html.match(/<\/title>/g).length, 1)
  assert.equal(meta(html, 'og:title'), `jar: ${title} | IssueTwin`)
  assert.ok(main(html).includes(title))
  assert.ok(main(pages([bug], index).get('bugs/index.html')).includes(title))
})

test('a bug that is still alive in the newest release offers no update', () => {
  const said = main(page(made('alive', { 1: 'obbb' })))
  assert.ok(said.includes('Born in 1.1.0. Still alive.'), said)
  assert.ok(said.includes('It is still there in 1.3.0, the newest release.'), said)
  assert.ok(said.includes('Since 15 February 2015.'), said)
  assert.doesNotMatch(said, /Update|gone|It lived/)
})

test('a bug alive in an older line says where the package is now', () => {
  const said = main(page(made('older', { 1: 'obb', 2: 'ooo' })))
  assert.ok(said.includes('Born in 1.1.0. Still alive in the newest 1.x.'), said)
  assert.ok(said.includes('2.x never had it. The newest one we ran is 2.2.0.'), said)
})

test('a newer line that could not run gets no claim', () => {
  const said = main(page(made('newer', { 1: 'obo', 2: 'nn' })))
  assert.ok(said.includes('Born in 1.1.0. Gone in 1.2.0.'), said)
  assert.ok(said.includes("2.1.0 is the newest release and it could not run. So we can't say for it."), said)
})

test('a bug with two lives shows both and no range that hides one', () => {
  const said = main(page(made('twice', { 1: 'obobo' })))
  assert.ok(said.includes('Born in 1.1.0. Gone in 1.2.0. Back in 1.3.0. Gone in 1.4.0.'), said)
  assert.ok(said.includes('It failed more than once. The cause can be a different one each time.'), said)
  assert.doesNotMatch(said, /answers below|It lived|January 2015 to|February 2015 to/)
})

test('releases that could not run around the birth or the end say by and claim no length', () => {
  const born = main(page(made('birth', { 1: 'onbbo' })))
  assert.ok(born.includes('First seen in 1.2.0. Gone in 1.4.0.'), born)
  assert.doesNotMatch(born, /Born in/)
  const gone = main(page(made('end', { 1: 'obbno' })))
  assert.ok(gone.includes('Born in 1.1.0. Gone by 1.4.0.'), gone)
  assert.ok(gone.includes('It is gone by 1.4.0.'), gone)
  assert.ok(gone.includes('Where it says “by” the release before could not run, so the exact one is not known.'), gone)
  assert.doesNotMatch(gone, /It lived|Gone in/)
})

test('every major version counts when more than one had the bug', () => {
  assert.match(main(page(made('all', { 1: 'oo', 2: 'obb', 3: 'obb' }))), /Alive in 2 of 3 major versions\./)
  assert.match(main(page(made('gap', { 1: 'obo', 2: 'nn', 3: 'obo' }))), /We can't say for 1 of 3 major versions\./)
})

test('a life that may have begun earlier is at least that long', () => {
  assert.match(main(page(made('early', { 1: 'onnnbbo' }))), /It lived for at least 2 months\./)
  assert.match(main(page(made('still', { 1: 'nbb' }))), /At least since 15 February 2015\./)
  assert.match(main(page(made('start', { 1: 'bbo' }))), /It lived for 2 months\./)
  const short = made('short', { 1: 'nbo' })
  short.dates['1.2.0'] = short.dates['1.1.0']
  assert.doesNotMatch(main(page(short)), /It lived/)
})

test('the report is named only when it lists more than our line found', () => {
  const said = fixed => main(page(made('told', { 1: 'obbo' }, { reportFixed: { 1: fixed } })))
  assert.match(said('1.4.0'), /still lists releases before 1\.4\.0/)
  for (const fixed of ['1.3.0', '1.2.0']) assert.doesNotMatch(said(fixed), /still lists/)
})

test('the picture shows the lines that had the bug', () => {
  const [, card] = pictures([made('far', { 1: 'obo', 2: 'o'.repeat(80), 3: 'ob' })])
  assert.deepEqual([card.input.jars.length, card.input.jars.filter(j => j.state === 'bug').length], [5, 2])
})

test('the host keeps the pages out of frames', () => {
  assert.match(read('_headers'), /^\/bugs\/\*\n {2}Content-Security-Policy: frame-ancestors 'none'$/m)
})

test('a release without a date gives no dates', () => {
  const bug = made('undated', { 1: 'obbo' })
  delete bug.dates['1.1.0']
  for (const one of [bug, { ...bug, dates: undefined }]) {
    const said = main(page(one))
    assert.ok(said.includes('Born in 1.1.0. Gone in 1.3.0.'), said)
    assert.doesNotMatch(said, /It lived|2015|NaN|undefined/)
    assert.doesNotMatch(pages([one], index).get('bugs/index.html'), /NaN|undefined/)
  }
})

test('a package taken off npm keeps its page and says so', () => {
  const html = page(made('left', { 1: 'obo' }, { offNpm: true }))
  const said = main(html)
  assert.ok(said.includes("jar is no longer on npm, so it can't be run here now."), said)
  assert.ok(said.includes('Born in 1.1.0. Gone in 1.2.0.'), said)
  assert.doesNotMatch(said, /Run it yourself|Update/)
  assert.doesNotMatch(html, /class="go"/)
})

test('the page of a removed bug is gone after the next build', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'issuetwin-'))
  try {
    mkdirSync(join(dir, 'bugs'))
    writeFileSync(join(dir, 'bugs', 'checked.json'), '[]')
    await writePages(dir, [made('stays', { 1: 'ob' }), made('goes', { 1: 'ob' })], index)
    assert.ok(existsSync(join(dir, 'bugs/goes/index.html')))
    await writePages(dir, [made('stays', { 1: 'ob' })], index)
    assert.deepEqual(readdirSync(join(dir, 'bugs')).sort(), ['checked.json', 'index.html', 'stays'])
    assert.doesNotMatch(readFileSync(join(dir, 'sitemap.xml'), 'utf8'), /goes/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the list holds 20 rows, the longest life first and unknown lengths last', () => {
  const bugs = Array.from({ length: 18 }, (_, i) => made(`bug-${i}`, { 1: `o${'b'.repeat((i * 7) % 18 + 1)}o` }))
  // Alive since its second release, checked in January 2027: by far the longest.
  bugs.push(made('alive', { 1: 'obb' }), made('unknown', { 1: 'obbno' }))
  const html = pages(bugs, index).get('bugs/index.html')
  const order = [...html.matchAll(/href="\/bugs\/([a-z0-9-]+)\/"/g)].map(m => m[1]).filter(id => id !== 'bugs')
  const months = id => (Number(id.slice(4)) * 7) % 18 + 1
  assert.deepEqual(order, ['alive', ...bugs.slice(0, 18).map(b => b.id).sort((a, b) => months(b) - months(a)), 'unknown'])
})

test('a long line of releases folds as the tool folds it', () => {
  const html = page(made('long', { 1: `${'o'.repeat(20)}${'b'.repeat(90)}${'o'.repeat(20)}` }))
  assert.deepEqual([...html.matchAll(/<summary aria-label="([^"]*)">\+(\d+)</g)].map(m => [m[1], m[2]]), [
    ['Show 14 more jars, from 1.3.0 to 1.16.0', '14'],
    ['Show 84 more jars, from 1.23.0 to 1.106.0', '84'],
    ['Show 14 more jars, from 1.113.0 to 1.126.0', '14']
  ])
  assert.equal(html.match(/<li class="(?:ok|bug|none)"/g).length, 130)
})

test('each page has its own title, description, address and picture', () => {
  const made1 = pages(checked, index), seen = []
  for (const [path, html] of made1) {
    if (!path.endsWith('.html')) continue
    const url = `https://issuetwin.pages.dev/${path.replace(/index\.html$/, '')}`
    assert.ok(html.includes(`<link rel="canonical" href="${url}">`), path)
    assert.equal(meta(html, 'og:url'), url)
    const title = decode(/<title>([^<]*)<\/title>/.exec(html)[1])
    assert.deepEqual([meta(html, 'og:title'), meta(html, 'twitter:title'), meta(html, 'twitter:card')], [title, title, 'summary_large_image'])
    assert.equal(meta(html, 'og:description'), meta(html, 'description'))
    assert.equal(meta(html, 'twitter:image'), meta(html, 'og:image'))
    assert.match(meta(html, 'og:image'), /^https:\/\/issuetwin\.pages\.dev\/img\/bugs\/[a-z0-9-]+_[0-9a-f]{12}\.png$/)
    seen.push([title, meta(html, 'description'), meta(html, 'og:image')])
    // Nothing runs and nothing comes from elsewhere.
    assert.doesNotMatch(html, /<script|<style| style=|src="(?!\/img\/)/, path)
    assert.match(html, /default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'/)
    assert.equal(html.match(/<a href="\/bugs\/" aria-current="page">Known bugs<\/a>/g).length, 1, path)
    assert.ok(html.includes(/<footer>[\s\S]*<\/footer>/.exec(index)[0]), 'the same footer')
  }
  assert.equal(seen.length, checked.length + 1)
  for (const at of [0, 1, 2]) assert.equal(new Set(seen.map(s => s[at])).size, seen.length, `field ${at}`)
})

test('two bugs that live in the same releases still get their own description', () => {
  const bugs = [made('one', { 1: 'obo' }), made('two', { 1: 'obo' })]
  assert.notEqual(meta(page(bugs[0], bugs), 'description'), meta(page(bugs[1], bugs), 'description'))
})

test('the sitemap and robots name the front page, the list and each bug', () => {
  const built = pages(checked, index)
  assert.deepEqual([...built.get('sitemap.xml').matchAll(/<loc>([^<]*)<\/loc>/g)].map(m => m[1]),
    ['', 'bugs/', ...checked.map(b => `bugs/${b.id}/`)].map(p => `https://issuetwin.pages.dev/${p}`))
  assert.equal(built.get('robots.txt'), 'User-agent: *\nAllow: /\nSitemap: https://issuetwin.pages.dev/sitemap.xml\n')
})

test('the page words hold no dash and no hyphen word', () => {
  const kinds = { alive: 'obbb', older: 'obb', gone: 'onbbnoo', twice: 'obobo', off: 'obo' }
  const bugs = Object.entries(kinds).map(([id, states]) => made(id, { 1: states, 2: 'oo', 3: 'nn' }, { reportFixed: { 1: '1.9.0' }, offNpm: id === 'off' }))
  for (const [path, html] of pages(bugs, index)) {
    if (!path.endsWith('.html')) continue
    for (const line of words(html)) assert.doesNotMatch(line, /—|–|\p{L}-\p{L}/u, `${path}: ${line}`)
  }
})

test('the key under the jars is the one of the front page', async () => {
  const { KEY } = await import('../js/words.js')
  assert.ok(index.includes(KEY))
  assert.ok(main(page(made('a', { 1: 'ob' }))).includes(KEY))
})
