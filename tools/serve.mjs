// Static files on 127.0.0.1 only.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.xml': 'application/xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' }

// The same headers the real host sends, from the same file.
async function headersFor(path) {
  const found = {}
  let on = false
  for (const line of (await readFile(join(ROOT, '_headers'), 'utf8')).split('\n').filter(Boolean)) {
    if (!line.startsWith(' ')) on = line.endsWith('*') ? path.startsWith(line.slice(0, -1)) : line === path
    else if (on) found[line.slice(0, line.indexOf(':')).trim().toLowerCase()] = line.slice(line.indexOf(':') + 1).trim()
  }
  return found
}

// The same redirects the real host reads. :name stands for one part of the path.
async function redirectFor(path) {
  for (const line of (await readFile(join(ROOT, '_redirects'), 'utf8')).split('\n')) {
    const [from, to, status] = line.trim().split(/\s+/)
    if (!status) continue
    const found = new RegExp(`^${from.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`).exec(path)
    if (found) return { status: Number(status), location: to.replace(/:(\w+)/g, (all, name) => found.groups?.[name] ?? all) }
  }
}

// The pages of known bugs are not files here. They are made when asked for, as npm run site writes them.
const PAGE = /^\/(?:bugs\/(?:[a-z0-9-]+\/)?|sitemap\.xml|robots\.txt)$/
async function read(path) {
  if (!PAGE.test(path)) return readFileInside(path === '/' ? 'index.html' : path)
  const { built } = await import('./pages.mjs')
  const text = (await built()).get(path.slice(1).replace(/(?<=\/)$/, 'index.html'))
  if (text === undefined) throw Error('no page')
  return text
}

function readFileInside(path) {
  const file = resolve(join(ROOT, path))
  if (!file.startsWith(resolve(ROOT) + sep) || file.slice(resolve(ROOT).length).includes(`${sep}.`)) throw Error('outside')
  return readFile(file)
}

export function serve(port = 8940) {
  const server = createServer(async (req, res) => {
    try {
      // A page elsewhere can point its own name at this computer, so only our own names are answered.
      if (!['127.0.0.1', 'localhost'].some(name => req.headers.host === `${name}:${server.address().port}`)) throw Error('outside')
      const asked = new URL(req.url, 'http://127.0.0.1').pathname, moved = await redirectFor(asked)
      if (moved) return res.writeHead(moved.status, { location: moved.location }).end()
      const path = decodeURIComponent(asked)
      // The host adds the slash to these two by itself.
      if (/^\/bugs(?:\/[a-z0-9-]+)?$/.test(path)) return res.writeHead(308, { location: `${path}/` }).end()
      const body = await read(path)
      res.writeHead(200, { ...await headersFor(path), 'content-type': TYPES[extname(path.endsWith('/') ? 'index.html' : path)] ?? 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
      res.end(body)
    } catch {
      res.writeHead(404, { 'content-type': TYPES['.html'] })
      res.end(await readFile(join(ROOT, '404.html')))
    }
  })
  return new Promise((done, fail) => server.once('error', fail).listen(port, '127.0.0.1', () => done(server)))
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await serve()
  console.log('http://127.0.0.1:8940/')
}
