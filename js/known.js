// What our checked bug file says about the packages of a project.
import { compare, inRange, parse } from './versions.js'

function exact(v, entry) {
  if (!Object.hasOwn(entry.releases, v)) return 'notChecked'
  if (entry.releases[v] === 'bug') return 'lives'
  if (entry.releases[v] !== 'ok') return 'unknown'
  const major = parse(v).nums[0]
  return Object.hasOwn(entry.reportFixed, major) && compare(v, entry.reportFixed[major]) < 0 ? 'listed' : 'healthy'
}

function ranged(range, entry) {
  const fits = Object.keys(entry.releases).filter(v => inRange(v, range) === true).sort(compare)
  if (!fits.length) return 'notChecked'
  const states = fits.map(v => exact(v, entry)), bugs = states.filter(s => s === 'lives').length
  if (bugs) return bugs === fits.length ? 'lives' : 'mayLive'
  return ['listed', 'unknown'].find(s => states.includes(s)) ?? 'healthy'
}

export function check(found, entries) {
  return found.flatMap(item => entries.filter(entry => entry.pkg === item.name)
    .map(entry => ({ entry, ...item, state: item.version === undefined ? ranged(item.range, entry) : exact(item.version, entry) })))
}
