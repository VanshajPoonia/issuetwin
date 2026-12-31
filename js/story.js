// Turns results in version order into claims. An unknown release never supports a claim.
const known = s => s === 'ok' || s === 'bug'

// rows: [{ state: 'ok' | 'bug' | 'none' | 'wait' }] of one major version, oldest first
export function life(rows) {
  const events = []
  let last = -1
  rows.forEach(({ state }, i) => {
    if (!known(state)) return
    const before = rows[last]?.state, sure = last === i - 1
    if (state === 'bug' && before !== 'bug') events.push({ i, kind: before === undefined ? 'first' : events.length ? 'back' : sure ? 'born' : 'first', sure: before !== undefined && sure })
    if (state === 'ok' && before === 'bug') events.push({ i, kind: 'gone', sure })
    last = i
  })
  const end = last < 0 ? 'cannot' : !events.length ? 'clean' : rows[last].state === 'ok' ? 'gone' : last === rows.length - 1 ? 'alive' : 'lastSeen'
  return { events, end, last, counts: rows.reduce((n, r) => ({ ...n, [r.state]: (n[r.state] ?? 0) + 1 }), {}) }
}

// rows: [{ out: string | null }] where null means unknown. The same output gets the same letter again.
export function changes(rows) {
  const letters = new Map(), groups = []
  let last = -1
  rows.forEach(({ out }, i) => {
    if (out == null) return
    if (!letters.has(out)) letters.set(out, letters.size)
    const g = groups.at(-1)
    if (g?.out === out) { g.to = i; g.count++ } else groups.push({ out, letter: letters.get(out), from: i, to: i, count: 1, sure: last >= 0 && last === i - 1 })
    last = i
  })
  return { groups, kinds: letters.size }
}

// rows: first is the version the person has, last is the target. Middle rows may still be 'wait'.
export function update(rows) {
  const a = rows[0].state, b = rows.at(-1).state
  if (!known(a) || !known(b)) return { verdict: 'unknown' }
  if (a === b) return { verdict: a === 'ok' ? 'same' : 'stillFalse' }
  let i = rows.length - 1, first = i
  while (i > 0 && rows[i].state !== a) { if (rows[i].state === b) first = i; i-- }
  return { verdict: b === 'bug' ? 'breaks' : 'fixed', at: first, after: i, sure: first === i + 1 }
}
