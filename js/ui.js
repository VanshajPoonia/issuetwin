// Small page pieces the three sections share. Text only ever goes in as text.
import { startRun } from './engine.js'
import { write } from './link.js'
import { answer } from './story.js'
import { draw } from './picture.js'
import { AFTER, AGAIN, BUTTON, REASON, jarText, couldNot, issueText, runOn } from './words.js'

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
  return unknown.length ? el('details', {}, el('summary', {}, couldNot(unknown.length)), el('ul', {}, ...[...by].map(([why, list]) => el('li', {}, `${why}: ${list.join(', ')}`)))) : null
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

// The headline comes just under the top unless it and the first jars are in view. A bar that sticks takes the bottom.
export function reveal(node) {
  const section = node.closest('section'), bar = section.querySelector('.bar'), last = section.querySelector('.results .jars li') ?? node
  const floor = innerHeight - (getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight : 0)
  if (node.getBoundingClientRect().top >= 0 && last.getBoundingClientRect().bottom <= floor) return
  node.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
}

// One button starts and stops. It never turns off, so focus stays on it.
export function mainButton(form, button, say, run) {
  const idle = button.textContent, section = button.closest('section')
  let active = null, since = 0
  form.addEventListener('submit', async e => {
    e.preventDefault()
    if (active) {
      if (performance.now() - since > 400) active.abort()
      return
    }
    const mine = active = new AbortController()
    since = performance.now()
    button.textContent = BUTTON.stop
    section.toggleAttribute('data-busy', true)
    let label
    try {
      label = await run(mine.signal)
    } finally {
      if (active === mine) {
        active = null
        button.textContent = label ?? idle
        section.toggleAttribute('data-busy', false)
        if (mine.signal.reason !== 'replaced' && say.textContent) reveal(say)
      }
    }
  })
  return {
    stop: reason => active?.abort(reason),
    reset: () => { if (!active) button.textContent = idle }
  }
}

const LOCAL = ['localhost', '127.0.0.1', '[::1]']

// The buttons after a result. copy false hides what would pin down an answer that changes by itself.
export function after({ share, report, picture, copy = true }) {
  const hash = write(share), url = hash && `${location.origin}${location.pathname}${hash}`
  const area = el('textarea', { readOnly: true, rows: 6, className: 'paste' })
  const fallback = el('label', { className: 'field', hidden: true }, AFTER.here, area)

  function copies(label, text) {
    const button = el('button', { type: 'button' }, label)
    let timer
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(text())
      } catch {
        fallback.hidden = false
        area.value = text()
        area.focus()
        area.select()
        return
      }
      button.textContent = AFTER.copied
      clearTimeout(timer)
      timer = setTimeout(() => { button.textContent = label }, 1500)
    }
    return button
  }

  const issue = () => issueText({
    ...report,
    run: runOn(navigator.userAgent, Intl.DateTimeFormat().resolvedOptions().timeZone, new Date()),
    link: LOCAL.includes(location.hostname) ? null : url
  })
  const download = el('button', { type: 'button' }, AFTER.picture)
  download.onclick = async () => {
    const href = URL.createObjectURL(await draw(picture))
    el('a', { href, download: `issuetwin-${share.pkg.replace(/^@/, '').replace('/', '_')}.png` }).click()
    setTimeout(() => URL.revokeObjectURL(href), 10000)
  }
  return el('div', { className: 'results' },
    el('div', { className: 'after' }, copy ? copies(AFTER.issue, issue) : null, url ? copies(AFTER.link, () => url) : null, copy ? download : null),
    fallback)
}
