// Which of the three sections shows. The address after # decides.
import * as life from './life.js'
import * as update from './update.js'

const PAGES = { life, update }
const SECTIONS = ['life', 'update', 'project']
const current = () => { const see = new URLSearchParams(location.hash.slice(1)).get('see'); return SECTIONS.includes(see) ? see : 'life' }

function open(focus) {
  const see = current()
  for (const page of Object.values(PAGES)) page.stop()
  for (const id of SECTIONS) document.getElementById(id).hidden = id !== see
  for (const a of document.querySelectorAll('nav a')) a.dataset.see === see ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')
  if (focus) document.querySelector(`#${see} h1`).focus()
}

addEventListener('hashchange', () => open(true))
open(false)
