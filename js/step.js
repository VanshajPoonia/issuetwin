// The one thing worth doing after a run, and the two repairs for code that says nothing.
import { newIssue, searchIssues } from './file.js'
import { NOTHING, NEXT, REPAIR, ISSUE, ASK, title, fence } from './words.js'
import { el } from './ui.js'

const main = (label, props = {}, look = 'go') => el(props.href ? 'a' : 'button', { className: look, ...props.href ? { target: '_blank', rel: 'noreferrer' } : { type: 'button' }, ...props }, label)
const PAGE = new Set(['document', 'window', 'localStorage', 'navigator', 'await'])
const panel = (...nodes) => el('div', { className: 'next' }, ...nodes)

// Code that printed nothing, used a name without an import or is false everywhere.
export function repair({ pkg, source, rows }, runAgain) {
  const outs = rows.filter(r => r.out != null).map(r => r.out)
  if (!outs.length) return null
  if (outs.every(o => o === NOTHING)) {
    const last = [...source.matchAll(/^(?:const|let|var)\s+([\w$]+)\s*=/gm)].at(-1)?.[1]
    return { headline: REPAIR.silent, node: panel(el('p', {}, REPAIR.silentWhy), last ? main(REPAIR.print(last), { onclick: () => runAgain(`${source}\nconsole.log(${last})`) }) : null) }
  }
  const bare = outs.map(o => /^Stopped: ReferenceError: ([A-Za-z_$][\w$]*) is not defined$/m.exec(o)?.[1])
  // A name the package itself misses, or one only a page has, is not a missing import.
  const theirs = source.split(/[^\w$]+/).includes(bare[0]) && !PAGE.has(bare[0])
  if (theirs && bare.every(b => b === bare[0])) return { headline: REPAIR.bare(bare[0]), node: panel(el('p', {}, REPAIR.bareWhy(bare[0], pkg)), main(REPAIR.add(bare[0], pkg), { onclick: () => runAgain(`import { ${bare[0]} } from '${pkg}'\n${source}`) })) }
  return null
}

// The text for a new issue. Outputs are cut so the whole fits in a link.
export const issueBody = ({ headline, parts, facts, code, run, link }, most) => [
  ASK, `**${headline}**`, fence(code, 'js'),
  ...parts.flatMap(p => [p.title, fence(p.out.length > most ? `${p.out.slice(0, most)}…` : p.out)]),
  facts.at(-1), run, link && `[Run it yourself](${link})`
].filter(Boolean).join('\n\n')

// issue is the one the code was read from. The way back to it leads and the rest comes second.
export function nextStep(step, { issue, ...told }) {
  const other = onward(step, told, issue ? 'quiet' : 'go', Boolean(issue))
  if (!issue) return other
  const back = main(ISSUE.back(issue.number), { href: `https://github.com/${issue.owner}/${issue.repo}/issues/${issue.number}` })
  back.addEventListener('click', () => told.tools.copy(told.tools.comment()))
  return panel(back, el('p', { className: 'help' }, ISSUE.send), ...other?.childNodes ?? [])
}

function onward(step, { job, marked, report, tools, story, run }, look, filed) {
  const top = marked.at(-1)
  if (step.kind === 'update' || step.kind === 'clean') {
    const said = step.kind === 'clean' ? NEXT.clean(step, top.major) : NEXT.update(step, top.major)
    return panel(el('p', {}, said), tools.copies(NEXT.install, () => `npm install ${job.pkg}@${step.to}`, look))
  }
  if (step.kind === 'newest') return panel(el('p', {}, NEXT.major(job.newest)), main(NEXT.runMajor(job.newest), { onclick: () => run(String(job.newest)) }, look))
  if (step.kind === 'older') return panel(el('p', {}, NEXT.same), main(NEXT.runAll(job.every), { onclick: () => run('all') }, look))
  if (step.kind !== 'file') return null
  const { repo } = job, last = top.rows.at(-1).v
  // The issue is there already, so no new one is offered.
  if (filed) return panel(el('p', {}, NEXT.alive(last)))
  if (!repo) return panel(el('p', {}, `${NEXT.alive(last)} ${NEXT.noRepo}`))
  const named = title(story, top.rows), full = { ...report, run: tools.run, link: tools.link }
  const body = issueBody(full, 300), href = newIssue(repo, named, body) ?? newIssue(repo, named, issueBody({ ...full, link: null }, 120))
  const open = main(NEXT.open(`${repo.owner}/${repo.repo}`), { href: href ?? `https://github.com/${repo.owner}/${repo.repo}/issues/new` })
  open.addEventListener('click', () => { navigator.clipboard.writeText(body).catch(() => {}) })
  const words = /\.([A-Za-z_$][\w$]{2,})\s*\(/.exec(job.source)?.[1] ?? job.pkg
  return panel(el('p', {}, NEXT.alive(last)), open, el('p', { className: 'help' }, href ? NEXT.opens : NEXT.long),
    el('p', { className: 'help' }, NEXT.secret),
    el('a', { href: searchIssues(repo, words), target: '_blank', rel: 'noreferrer' }, NEXT.look))
}
