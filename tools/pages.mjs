// Writes a plain page for every checked bug from bugs/checked.json. No browser and no network.
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { folded, life } from '../js/story.js'
import { next } from '../js/verdict.js'
import { SITE, write } from '../js/link.js'
import { compare, parse } from '../js/versions.js'
import * as words from '../js/words.js'

const { BUGS, KEY, NEXT, NOTE, PROJECT } = words
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const CSP = "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'"

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const safe = text => String(text).replace(/[&<>"']/g, c => ESCAPES[c])
const tag = (name, text, cls) => text ? `<${name}${cls ? ` class="${cls}"` : ''}>${safe(text)}</${name}>` : ''

// Every bug has to be fit for a page before anything is written.
function sound(bugs) {
  const seen = new Set()
  for (const { id, source, releases } of bugs) {
    if (typeof id !== 'string' || id.length > 80 || !ID.test(id)) throw Error(`not a safe id: ${JSON.stringify(id)}`)
    if (seen.has(id)) throw Error(`two bugs have the id ${id}`)
    seen.add(id)
    if (!String(source).startsWith('https://')) throw Error(`${id}: the source is not an https address`)
    if (!Object.values(releases).includes('bug')) throw Error(`${id}: no release with the bug`)
  }
}

const majorOf = v => parse(v).nums[0]

// Everything one page says. A line is shown from the first that had the bug, if any of its releases ran.
function story(bug) {
  const rows = Object.keys(bug.releases).sort(compare).map(v => ({ v, state: bug.releases[v], date: bug.dates?.[v] ?? null }))
  const every = [...new Set(rows.map(r => majorOf(r.v)))].map(major => ({ major, rows: rows.filter(r => majorOf(r.v) === major) }))
  const groups = every.slice(every.findIndex(g => g.rows.some(r => r.state === 'bug'))).filter(g => g.rows.some(r => r.state !== 'none'))
  const newest = every.at(-1).major, last = rows.at(-1)
  const say = groups => words.lifeWords({ groups, newest, left: 0, want: bug.want, seconds: 0 })
  // One line that had it tells its own story. With more, every line of the package is counted, as the tool does.
  const sick = groups.filter(g => g.rows.some(r => r.state === 'bug')), said = say(groups)
  const headline = say(sick.length === 1 ? sick : every).headline
  const one = groups.length === 1
  const spans = groups.map(g => ({ major: g.major, rows: g.rows, story: life(g.rows) }))
  const lived = spans.map(words.lived)
  // How long its longest life was. One that still goes on counts up to the day it was checked.
  const length = Math.max(-1, ...spans.map(g => {
    const span = words.span(g)
    return span && (span.whole || !span.to) ? new Date(span.to ?? bug.checkedOn) - new Date(span.from) : -1
  }))
  // The report can name more releases than our line fails on.
  const listed = spans.flatMap(g => {
    const from = g.story.end === 'gone' && g.rows[g.story.events.at(-1).i].v, fixed = bug.reportFixed[g.major]
    return from && fixed && compare(from, fixed) < 0 ? [BUGS.listed(from, fixed)] : []
  })
  const top = groups.at(-1), step = next(groups, newest)
  const advice = bug.offNpm ? [BUGS.off(bug.pkg)] : [
    step.kind === 'update' && NEXT.update(step, top.major),
    step.kind === 'clean' && NEXT.clean(step, top.major),
    step.kind === 'newest' && NEXT.major(step.major),
    step.kind === 'file' && NEXT.alive(top.rows.at(-1).v),
    last.state === 'none' && majorOf(last.v) > top.major && words.NEWEST_UNKNOWN(last.v)
  ].filter(Boolean)
  const notes = said.notes.map(n => n === NOTE.again ? NOTE.twice : n)
  // Lines that never had the bug stand back, so the one that had it is seen first.
  const had = spans.flatMap((g, i) => g.story.end === 'clean' ? [] : [i])
  // The link runs the line that had the bug, so the tool gives the same headline.
  const link = write({ see: 'life', way: 'true', pkg: bug.pkg, major: had.length === 1 ? String(groups[had[0]].major) : 'all', want: bug.want, codes: [bug.line] })
  if (!link) throw Error(`${bug.id}: the line is too long for a link`)
  return { bug, groups, one, had, headline, lines: said.lines, lived, length, listed, advice, notes, link: `/${link}` }
}

// The longest life first. Bugs we can't give a length come last.
const stories = bugs => bugs.map(story).sort((a, b) => b.length - a.length || a.bug.id.localeCompare(b.bug.id))

// The same result card the tool draws, and one for the list.
function card(found) {
  const jars = found.had.flatMap(i => found.groups[i].rows).map(r => ({ state: r.state, letter: '' }))
  return { headline: found.headline, pkg: found.bug.pkg, code: found.bug.line, jars }
}
const listCard = all => ({ headline: BUGS.count(all.length), pkg: [...new Set(all.map(s => s.bug.pkg))].join(', '), code: '', jars: all.map(() => ({ state: 'bug', letter: '' })) })

// A new name when the data changes, so an old picture can't pass for the new one.
const picture = (name, input) => ({ file: `img/bugs/${name}_${createHash('sha256').update(JSON.stringify(input)).digest('hex').slice(0, 12)}.png`, input })

export function pictures(bugs) {
  sound(bugs)
  const all = stories(bugs)
  return [picture('all', listCard(all)), ...all.map(s => picture(s.bug.id, card(s)))]
}

// The header of the front page, with its addresses made to work from anywhere.
const headerOf = index => /<header[\s\S]*?<\/header>/.exec(index)[0]
  .replace(/ data-see="\w+"/g, '')
  .replace(/href="#see=/g, 'href="/#see=')
  .replace('href="bugs/"', 'href="/bugs/" aria-current="page"')
  .replace(/src="img\//g, 'src="/img/')
  .replace(/<img class="logo"[^>]*>/, '<a href="/">$&</a>')

function html(index, { path, title, description, image, alt, body }) {
  const url = `${SITE}${path}`
  const property = (name, text) => `<meta property="${name}" content="${safe(text)}">`
  const named = (name, text) => `<meta name="${name}" content="${safe(text)}">`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${safe(title)}</title>
${named('description', description)}
${property('og:type', 'website')}
${property('og:url', url)}
${property('og:title', title)}
${property('og:description', description)}
${property('og:image', `${SITE}${image}`)}
${property('og:image:width', 1200)}
${property('og:image:height', 630)}
${property('og:image:alt', alt)}
${named('twitter:card', 'summary_large_image')}
${named('twitter:title', title)}
${named('twitter:description', description)}
${named('twitter:image', `${SITE}${image}`)}
<link rel="canonical" href="${safe(url)}">
<link rel="icon" href="/img/icon-32.png">
<link rel="apple-touch-icon" href="/img/apple-180.png">
<link rel="stylesheet" href="/css/site.css">
<link rel="stylesheet" href="/css/bugs.css">
</head>
<body>
${headerOf(index)}
<main>
${body}
</main>
${/<footer>[\s\S]*<\/footer>/.exec(index)[0]}
</body>
</html>
`
}

function jar(row) {
  const said = safe(words.jarText(row))
  return `<li class="${safe(row.state)}" title="${said}"><div class="jar">${row.state === 'bug' ? '<img src="/img/beetle.webp" alt="">' : ''}</div><span aria-hidden="true">${safe(row.v)}</span><span class="sr">${said}</span></li>`
}

// The same folding as the tool, opened without any script.
const shelf = rows => `<ol class="jars">${folded(rows.map(r => r.state)).map(([from, to, fold]) => {
  const part = rows.slice(from, to), jars = part.map(jar).join('')
  if (!fold) return jars
  return `<li class="fold"><details><summary aria-label="${safe(words.fold(part.length, part[0].v, part.at(-1).v))}">+${part.length}</summary><ol class="jars">${jars}</ol></details></li>`
}).join('')}</ol>`

function bugPage(index, found) {
  const { bug, one, had, headline, lines, lived, advice, listed, notes, link, groups } = found
  const part = i => `${one ? '' : `${tag('p', lines[i], 'line')}\n${tag('p', lived[i])}\n`}${shelf(groups[i].rows)}`
  const rest = groups.map((_, i) => i).filter(i => !had.includes(i))
  const path = `bugs/${bug.id}/`, title = `${bug.pkg}: ${bug.title} | IssueTwin`
  const body = `<section id="bug">
<p class="pkg">${safe(bug.pkg)}</p>
<h1>${safe(bug.title)}</h1>
${tag('p', bug.about, 'lead')}
<div class="story">
${tag('p', headline, 'say')}
${one ? tag('p', lived[0]) : ''}
${advice.map(line => tag('p', line, 'ask')).join('\n')}
${[...listed, ...notes].map(line => tag('p', line)).join('\n')}
</div>
<div class="sheet">
<h2>${safe(BUGS.line)}</h2>
<pre tabindex="0">${safe(bug.line)}</pre>
<p class="help">${safe(BUGS.m(bug.pkg))}</p>
</div>
${bug.offNpm ? '' : `<div class="bar"><a class="go" href="${safe(link)}">${safe(BUGS.run)}</a></div>`}
<div class="shelf">
${had.map(part).join('\n')}
<p class="key">${safe(KEY)}</p>
${rest.length ? `<details class="rest"><summary>${safe(BUGS.rest(rest.length))}</summary>\n${rest.map(part).join('\n')}\n</details>` : ''}
</div>
<div class="about">
<a href="${safe(bug.source)}" rel="noreferrer">${safe(BUGS.source)}</a>
${tag('p', PROJECT.checkedOn(bug.checkedOn))}
${tag('p', BUGS.only)}
</div>
</section>`
  const description = [`${bug.pkg}: ${bug.title}.`, bug.about, headline, ...had.flatMap(i => [had.length > 1 && lines[i], lived[i]])].filter(Boolean).join(' ')
  return html(index, { path, title, description, image: picture(bug.id, card(found)).file, alt: `${bug.pkg}: ${headline}`, body })
}

function listPage(index, all) {
  // With more than one line, each one stands right above its own dates.
  const told = ({ had, lines, lived }) => had.flatMap(i => [had.length > 1 && lines[i], lived[i]]).map(line => tag('p', line)).join('\n')
  const row = ({ bug, headline, ...found }) => `<li>
<div>
<p class="pkg">${safe(bug.pkg)}</p>
<h2><a href="/bugs/${bug.id}/">${safe(bug.title)}</a></h2>
</div>
<div>
${tag('p', headline, 'told')}
${told(found)}
</div>
</li>`
  const body = `<section id="bugs">
<h1>${safe(BUGS.title)}</h1>
<p class="lead">${safe(BUGS.lead)}</p>
<ol class="cards list">
${all.map(row).join('\n')}
</ol>
</section>`
  const title = `${BUGS.title} in npm packages | IssueTwin`, input = listCard(all)
  return html(index, { path: 'bugs/', title, description: `${BUGS.count(all.length)} in ${input.pkg}. ${BUGS.lead}`, image: picture('all', input).file, alt: input.headline, body })
}

// Every file of the pages by its path in the site.
export function pages(bugs, index) {
  sound(bugs)
  const all = stories(bugs), addresses = ['', 'bugs/', ...bugs.map(b => `bugs/${b.id}/`)]
  return new Map([
    ['bugs/index.html', listPage(index, all)],
    ...all.map(found => [`bugs/${found.bug.id}/index.html`, bugPage(index, found)]),
    ['sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${addresses.map(a => `<url><loc>${SITE}${a}</loc></url>`).join('\n')}\n</urlset>\n`],
    ['robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`]
  ])
}

// Takes the old pages away first, so a removed bug leaves none behind. The list the front page loads goes without dates.
export async function writePages(dir, bugs, index) {
  const made = pages(bugs, index)
  const old = await readdir(join(dir, 'bugs'), { withFileTypes: true }).catch(e => { if (e.code === 'ENOENT') return []; throw e })
  for (const entry of old.filter(e => e.isDirectory())) await rm(join(dir, 'bugs', entry.name), { recursive: true })
  for (const [path, text] of made) {
    await mkdir(dirname(join(dir, path)), { recursive: true })
    await writeFile(join(dir, path), text)
  }
  await writeFile(join(dir, 'bugs', 'checked.json'), JSON.stringify(bugs.map(({ dates, ...bug }) => bug)))
}

const source = name => readFile(new URL(`../${name}`, import.meta.url), 'utf8')
export const checked = async () => JSON.parse(await source('bugs/checked.json'))
// The pages as the files stand now, for the local server.
export const built = async () => pages(await checked(), await source('index.html'))

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await writePages(process.argv[2] ?? fileURLToPath(new URL('../site', import.meta.url)), await checked(), await source('index.html'))
}
