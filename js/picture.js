// The picture to post: headline, package, code and the jars.
import { more } from './words.js'

const W = 1200, H = 630, EDGE = 48, WIDE = W - EDGE * 2
const GROUND = '#2B1330', BUG = '#FF5B2E', GLASS = '#BFF2DE', PAPER = '#FFF8EF'
const MONO = 'ui-monospace, Menlo, monospace'

const image = src => new Promise((done, fail) => {
  const img = new Image()
  img.onload = () => done(img)
  img.onerror = () => fail(Error(`no picture ${src}`))
  img.src = src
})

function cut(ctx, text) {
  if (ctx.measureText(text).width <= WIDE) return text
  const letters = [...text]
  while (letters.length && ctx.measureText(`${letters.join('')}…`).width > WIDE) letters.pop()
  return `${letters.join('')}…`
}

function wrap(ctx, text) {
  const lines = ['']
  for (const word of text.split(' ')) {
    const tried = lines.at(-1) ? `${lines.at(-1)} ${word}` : word
    if (ctx.measureText(tried).width <= WIDE || !lines.at(-1)) lines[lines.length - 1] = tried
    else lines.push(word)
  }
  return lines
}

// From 64 px down to 36 px until the headline fits on 3 lines.
function headline(ctx, text) {
  let size = 68, lines
  do {
    size -= 4
    ctx.font = `700 ${size}px Onest`
    lines = wrap(ctx, text)
  } while (lines.length > 3 && size > 36)
  if (lines.length > 3) lines = [...lines.slice(0, 2), cut(ctx, lines.slice(2).join(' '))]
  lines.forEach((line, i) => ctx.fillText(line, EDGE, EDGE + size + i * size * 1.12))
}

function jar(ctx, { state, letter }, x, y, beetle) {
  ctx.globalAlpha = state === 'none' || state === 'wait' ? .55 : 1
  ctx.fillStyle = ctx.strokeStyle = GLASS
  ctx.lineWidth = 2.5
  ctx.fillRect(x + 2, y, 24, 5)
  ctx.setLineDash(state === 'none' ? [4, 3] : [])
  ctx.beginPath()
  ctx.roundRect(x, y + 8, 28, 34, [2, 2, 6, 6])
  ctx.stroke()
  if (letter) {
    ctx.font = `700 15px ${MONO}`
    ctx.textAlign = 'center'
    ctx.fillText(letter, x + 14, y + 31)
    ctx.textAlign = 'left'
  } else if (state === 'bug') ctx.drawImage(beetle, x + 6, y + 13, 16, 24)
  ctx.globalAlpha = 1
  ctx.setLineDash([])
}

// A picture holds 60 jars. With more it starts a little before the first bug, or before the first other answer.
export function inView(jars, most = 60) {
  const bug = jars.findIndex(j => j.state === 'bug'), at = bug >= 0 ? bug : jars.findIndex(j => j.letter !== jars[0].letter)
  const from = Math.max(0, Math.min(at - 10, jars.length - most))
  return jars.slice(from, from + most)
}

export async function draw({ headline: said, pkg, code, jars }) {
  await Promise.all(['700 64px Onest', '600 28px Onest'].map(font => document.fonts.load(font)))
  const [word, beetle] = await Promise.all(['img/word.webp', 'img/beetle.webp'].map(image))
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H })
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = GROUND
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = PAPER
  headline(ctx, said)
  ctx.font = '600 28px Onest'
  ctx.fillStyle = BUG
  ctx.fillText(cut(ctx, pkg), EDGE, 340)
  ctx.font = `22px ${MONO}`
  ctx.fillStyle = PAPER
  ctx.fillText(cut(ctx, code.replace(/\s+/g, ' ')), EDGE, 378)
  // A short row is drawn larger, up to twice the size.
  const big = Math.max(1, Math.min(2, WIDE / (jars.length * 37)))
  ctx.save()
  ctx.translate(EDGE, 405)
  ctx.scale(big, big)
  inView(jars).forEach((j, i) => jar(ctx, j, (i % 30) * 37, Math.floor(i / 30) * 54, beetle))
  ctx.restore()
  if (jars.length > 60) {
    ctx.font = '600 24px Onest'
    ctx.fillStyle = PAPER
    ctx.fillText(more(jars.length - 60), EDGE, H - EDGE - 8)
  }
  const wide = word.width * 44 / word.height
  ctx.drawImage(word, W - EDGE - wide, H - EDGE - 44, wide, 44)
  return new Promise(done => canvas.toBlob(done, 'image/png'))
}
