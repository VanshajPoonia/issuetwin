// Turns results in version order into claims. An unknown release never supports a claim.
const known = s => s === 'ok' || s === 'bug'
// What a release answered, or null when we do not know. The hash tells apart long outputs.
export const answer = r => known(r.state) ? r.state : r.out == null ? null : r.out + (r.hash ?? '')

// The releases to run once more: the newest known one and both sides of each change, newest first, 12 at most.
export function doubtful(groups) {
  const answered = groups.map(rows => rows.filter(r => answer(r) !== null))
  const picked = new Set(answered.flat().slice(-1))
  for (const rows of answered.toReversed()) {
    // Somebody can call the first answer the bug, so it counts as soon as a second one exists.
    const mixed = new Set(rows.map(answer)).size > 1
    for (let i = rows.length - 1; i >= 0; i--) {
      if (i ? answer(rows[i]) === answer(rows[i - 1]) : !(rows[i].state === 'bug' || mixed && rows[i].state === 'ran')) continue
      for (const r of [rows[i], rows[i - 1]]) if (r && picked.size < 12) picked.add(r)
    }
  }
  return [...picked]
}

// Where a row of jars folds: of more than 8 equal ones the middle goes away. Gives [from, to, folded].
export function folded(kinds) {
  const parts = []
  for (let i = 0, end; i < kinds.length; i = end) {
    for (end = i; end < kinds.length && kinds[end] === kinds[i];) end++
    if (end - i > 8) parts.push([i, i + 3, false], [i + 3, end - 3, true], [end - 3, end, false])
    else parts.push([i, end, false])
  }
  return parts
}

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

// rows: [{ out: string | null, hash, cut }] where null means unknown. The same output gets the same letter again.
export function changes(rows) {
  const letters = new Map(), groups = []
  let last = -1
  rows.forEach((row, i) => {
    if (row.out == null) return
    const key = answer(row)
    if (!letters.has(key)) letters.set(key, letters.size)
    const g = groups.at(-1)
    if (g?.key === key) { g.to = i; g.count++ } else groups.push({ key, out: row.out, cut: row.cut === true, letter: letters.get(key), from: i, to: i, count: 1, sure: last >= 0 && last === i - 1 })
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
