// One reply from the box becomes one state.
import { REASON, STOPPED, NOTHING } from './words.js'

// The browser build is to blame for these, whatever the line was about.
const BUILD = /dynamically require|(require|process|Buffer|global|__dirname|module) is not defined|Failed to bundle/

const none = (why, extra) => ({ state: 'none', why, ...extra })
const state = s => ({ state: s, why: '' })

export function judge(reply, want) {
  const { phase } = reply
  if (phase === 'done') {
    if (want === 'throws') return state('bug')
    if (want === 'runs' || reply.answer === true) return state('ok')
    return reply.answer === false ? state('bug') : none(REASON.notBoolean(reply.value))
  }
  if (phase === 'threw') {
    if (BUILD.test(reply.msg)) return none(REASON.noBrowser)
    if (reply.from === 'package' && want === 'throws') return state('ok')
    if (reply.from === 'package' && want === 'runs') return state('bug')
    return none(REASON.threw(reply.msg), { threw: reply.from })
  }
  if (phase === 'slow') return none(REASON.slow)
  if (phase === 'slowLoad') return none(REASON.slowLoad)
  if (phase === 'flood') return none(REASON.flood)
  return none(REASON.noBrowser)
}

// What a release printed, or null when we do not know.
export function output(reply) {
  if (reply.phase === 'done') return reply.out || NOTHING
  if (reply.phase !== 'threw' || BUILD.test(reply.msg)) return null
  return [reply.out, STOPPED + reply.msg].filter(Boolean).join('\n')
}
