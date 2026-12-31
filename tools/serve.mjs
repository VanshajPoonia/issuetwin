// Static files on 127.0.0.1 only.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' }

// The same headers the real host sends, from the same file.
async function headersFor(path) {
  const found = {}
  let on = false
  for (const line of (await readFile(join(ROOT, '_headers'), 'utf8')).split('\n').filter(Boolean)) {
    if (!line.startsWith(' ')) on = line === '/*' || line === path
    else if (on) found[line.slice(0, line.indexOf(':')).trim().toLowerCase()] = line.slice(line.indexOf(':') + 1).trim()
  }
  return found
}

export function serve(port = 8940) {
  const server = createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname)
      const file = resolve(join(ROOT, path === '/' ? 'index.html' : path))
      if (!file.startsWith(resolve(ROOT) + sep) || file.slice(resolve(ROOT).length).includes(`${sep}.`)) throw Error('outside')
      const body = await readFile(file)
      res.writeHead(200, { ...await headersFor(path), 'content-type': TYPES[extname(file)] ?? 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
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
