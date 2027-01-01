// The names a package gives out in two releases, compared.
import { startRun } from './engine.js'

export function compareNames(a, b) {
  const old = new Set(a), now = new Set(b)
  return { gone: a.filter(n => !now.has(n)), added: b.filter(n => !old.has(n)) }
}

// Both releases together in the closed box. A side that did not run is null, with why in reasons.
export async function names({ pkg, releases }, signal) {
  const rows = releases.map(v => ({ v, state: 'wait' }))
  const run = startRun({ pkg, rows, kind: 'names', onRow: (i, result) => Object.assign(rows[i], result), onCount: () => {} })
  signal.addEventListener('abort', run.stop)
  if (signal.aborted) run.stop()
  const { end, why } = await run.finished
  signal.removeEventListener('abort', run.stop)
  return { end, why, got: rows.map(r => r.names ?? null), reasons: rows.map(r => r.why ?? '') }
}
