// Which of the three sections shows. The address after # decides.
import * as life from './life.js'
import * as update from './update.js'
import { readLink } from './link.js'
import { LINK } from './words.js'

const PAGES = { life, update }
const SECTIONS = ['life', 'update', 'project']
const current = () => { const see = new URLSearchParams(location.hash.slice(1)).get('see'); return SECTIONS.includes(see) ? see : 'life' }

function open(focus) {
  const see = current(), link = readLink(location.hash)
  // A new link replaces what its section was doing. Any other move only stops it.
  for (const [id, page] of Object.entries(PAGES)) page.stop(link && id === see ? 'replaced' : undefined)
  for (const id of SECTIONS) document.getElementById(id).hidden = id !== see
  for (const a of document.querySelectorAll('nav a')) a.dataset.see === see ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')
  for (const banner of document.querySelectorAll('.banner')) banner.hidden = true
  if (link && PAGES[see]) {
    if (!link.problem) PAGES[see].fromLink(link)
    const banner = document.querySelector(`#${see} .banner`)
    banner.textContent = LINK[link.problem ?? 'shared']
    banner.hidden = false
  }
  if (focus) document.querySelector(`#${see} h1`).focus()
}

addEventListener('submit', e => { const banner = e.target.closest('section').querySelector('.banner'); if (banner) banner.hidden = true })

addEventListener('hashchange', () => open(true))
open(false)
