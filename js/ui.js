// Small page pieces the three sections share. Text only ever goes in as text.
import { startRun } from './engine.js'
import { write } from './link.js'
import { answer } from './story.js'
import { draw } from './picture.js'
import { AFTER, AGAIN, BUTTON, REASON, jarText, couldNot, fold, issueText, runOn } from './words.js'

export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children.filter(c => c !== null && c !== ''))
  return node
}

// Browsers without field-sizing get their text areas grown by hand.
export function grow(area) {
  if (CSS.supports('field-sizing', 'content') || area.classList.contains('paste')) return
  area.style.height = 'auto'
  area.style.height = `${area.scrollHeight + 2}px`
}

export function jar(row) {
  const li = el('li', {},
    el('div', { className: 'jar' }, el('img', { src: 'img/beetle.webp', alt: '' }), el('span', { className: 'letter', ariaHidden: 'true' })),
    el('span', { ariaHidden: 'true' }, row.v),
    el('span', { className: 'sr' }))
  paint(li, row)
  return li
}

export function paint(li, row, letter) {
  li.className = letter ? 'letter' : row.state
  li.title = li.querySelector('.sr').textContent = jarText(row, letter)
  li.querySelector('.letter').textContent = letter ?? ''
}

export const jarList = items => el('ol', { className: 'jars' }, ...items)

// A long row of equal jars folds into one step. Pressing it shows them all.
export function shelf(jars, kinds) {
  const shown = []
  for (let i = 0, end; i < jars.length; i = end) {
    for (end = i; end < jars.length && kinds[end] === kinds[i];) end++
    const row = jars.slice(i, end), middle = row.length > 8 ? row.slice(3, -3) : []
    if (!middle.length) { shown.push(...row); continue }
    const more = el('button', { type: 'button', ariaLabel: fold(middle.length, middle[0].title, middle.at(-1).title) }, `+${middle.length}`), li = el('li', { className: 'fold' }, more)
    more.onclick = () => { li.replaceWith(...middle); middle[0].tabIndex = -1; middle[0].focus() }
    shown.push(...row.slice(0, 3), li, ...row.slice(-3))
  }
  return jarList(shown)
}

// Lays nodes out without taking out the ones already in place, so no beetle drops twice.
export function arrange(parent, nodes) {
  const wanted = nodes.filter(Boolean)
  for (const child of [...parent.children]) if (!wanted.includes(child)) child.remove()
  wanted.forEach((node, i) => { if (parent.children[i] !== node) parent.insertBefore(node, parent.children[i] ?? null) })
}

export const notes = list => list.length ? el('ul', { className: 'notes' }, ...list.map(n => el('li', {}, n))) : null

// Why releases could not run, one line for each reason.
export function reasons(rows) {
  const by = new Map(), unknown = rows.filter(r => r.state === 'none')
  for (const r of unknown) by.set(r.why, [...by.get(r.why) ?? [], r.v])
  return unknown.length ? el('details', { open: unknown.length === rows.length }, el('summary', {}, couldNot(unknown.length)), el('ul', {}, ...[...by].map(([why, list]) => el('li', {}, `${why}: ${list.join(', ')}`)))) : null
}

export function inBox(job, signal) {
  const run = startRun(job)
  signal.addEventListener('abort', run.stop)
  if (signal.aborted) run.stop()
  return run.finished
}

const SLOW = [REASON.slow, REASON.slowLoad], ABSENT = [REASON.missing, REASON.noBrowser]

// Releases once more, to find answers that change by themselves. differs and unsure count only when that run ended done.
// A release that ran out of time or could not load gave no second answer, so it is not a different one.
export async function recheck(job, before, signal) {
  const rows = before.map(r => ({ v: r.v, state: 'wait' }))
  const end = await inBox({ ...job, rows, onRow: (i, result) => Object.assign(rows[i], result), onCount: () => {} }, signal)
  const done = end.end === 'done', among = list => rows.some(r => list.includes(r.why))
  const differs = done && rows.some((r, i) => ![...SLOW, ...ABSENT].includes(r.why) && answer(r) !== answer(before[i]))
  return { ...end, differs, unsure: !done ? '' : among(SLOW) ? AGAIN.slow : among(ABSENT) ? AGAIN.gone : '' }
}

// The headline comes just under the top unless it and the first jars or row are in view. A bar that sticks takes the bottom.
export function reveal(node) {
  const section = node.closest('section'), bar = section.querySelector('.bar'), last = section.querySelector('.results .jars li, .results .packages > li') ?? node
  const floor = innerHeight - (getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight : 0)
  if (node.getBoundingClientRect().top >= 0 && last.getBoundingClientRect().bottom <= floor) return
  node.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
}

// One button starts and stops. It never turns off, so focus stays on it. named can say what it does just now.
export function mainButton(form, button, say, run, named = () => undefined) {
  const first = button.textContent, section = button.closest('section'), idle = () => named() ?? first
  let active = null, since = 0, held = 0, current = Promise.resolve()
  async function go(mine) {
    let label
    try {
      label = await run(mine.signal)
    } finally {
      if (active === mine) {
        active = null
        button.textContent = label ?? idle()
        section.toggleAttribute('data-busy', false)
        if (mine.signal.reason !== 'replaced' && say.textContent) reveal(say)
      }
    }
  }
  form.addEventListener('submit', e => {
    e.preventDefault()
    if (active) {
      if (performance.now() - since > 400) active.abort()
      return
    }
    if (performance.now() < held) return
    active = new AbortController()
    since = performance.now()
    button.textContent = BUTTON.stop
    section.toggleAttribute('data-done', false)
    section.toggleAttribute('data-busy', true)
    current = go(active)
  })
  return {
    // A button on the page that runs something itself. What still runs is dropped first.
    async start() {
      active?.abort('replaced')
      await current
      held = 0
      form.requestSubmit()
    },
    stop: reason => active?.abort(reason),
    // The second press of a double press must not do what the button says now.
    hold: () => { held = performance.now() + 400 },
    reset: () => { if (!active) button.textContent = idle() }
  }
}

const LOCAL = ['localhost', '127.0.0.1', '[::1]']

// Hands a file to the browser to keep.
function save(blob, name) {
  const href = URL.createObjectURL(blob)
  el('a', { href, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(href), 10000)
}

// The buttons after a result. copy false hides what would pin down an answer that changes by itself. test: { name, text }
export function after({ share, report, picture, copy = true, test }) {
  const hash = write(share), url = hash && `${location.origin}${location.pathname}${hash}`
  const area = el('textarea', { readOnly: true, rows: 6, className: 'paste' })
  const fallback = el('label', { className: 'field', hidden: true }, AFTER.here, area)

  // false when the clipboard refused. The text then stands in a field to copy by hand.
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      fallback.hidden = false
      area.value = text
      area.focus()
      area.select()
      return false
    }
  }

  function bind(button, label, text) {
    let timer
    button.onclick = async () => {
      if (!await copy(text())) return
      button.textContent = AFTER.copied
      clearTimeout(timer)
      timer = setTimeout(() => { button.textContent = label }, 1500)
    }
    return button
  }
  const copies = (label, text, className = '') => bind(el('button', { type: 'button', className }, label), label, text)

  const run = runOn(navigator.userAgent, Intl.DateTimeFormat().resolvedOptions().timeZone, new Date()), link = LOCAL.includes(location.hostname) ? null : url
  const issue = () => issueText({ ...report, run, link })
  const download = el('button', { type: 'button' }, AFTER.picture)
  download.onclick = async () => save(await draw(picture), `issuetwin-${share.pkg.replace(/^@/, '').replace('/', '_')}.png`)
  const proof = test && el('button', { type: 'button' }, AFTER.test)
  if (proof) proof.onclick = () => save(new Blob([test.text], { type: 'text/javascript' }), test.name)
  return { copies, bind, copy, comment: issue, hash, run, link, node: el('div', { className: 'results' },
    el('div', { className: 'after' }, copy ? copies(AFTER.issue, issue) : null, url ? copies(AFTER.link, () => url) : null, copy ? download : null, proof),
    proof ? el('p', { className: 'help' }, AFTER.testHelp) : null,
    fallback) }
}
