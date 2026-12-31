// Small page pieces the three sections share. Text only ever goes in as text.
import { startRun } from './engine.js'
import { BUTTON, jarText, couldNot } from './words.js'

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

// One button starts and stops. It never turns off, so focus stays on it.
export function mainButton(form, button, run) {
  const idle = button.textContent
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
    let label
    try {
      label = await run(mine.signal)
    } finally {
      if (active === mine) {
        active = null
        button.textContent = label ?? idle
      }
    }
  })
  return {
    stop: reason => active?.abort(reason),
    reset: () => { if (!active) button.textContent = idle }
  }
}
