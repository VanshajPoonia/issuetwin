// The one thing worth doing after a run, and the two repairs for code that says nothing.
import { newIssue, searchIssues } from './file.js'
import { NEXT, REPAIR, ISSUE, ASK, title, fence } from './words.js'
import { el } from './ui.js'

const main = (label, props = {}, look = 'go') => el(props.href ? 'a' : 'button', { className: look, ...props.href ? { target: '_blank', rel: 'noreferrer' } : { type: 'button' }, ...props }, label)
const panel = (...nodes) => el('div', { className: 'next' }, ...nodes)

// The way out for code that said nothing. lack comes from lacks() in verdict.js.
export function repair({ headline, name }, pkg, source, runAgain) {
  if (name) return { headline, node: panel(el('p', {}, REPAIR.bareWhy(name, pkg)), main(REPAIR.add(name, pkg), { onclick: () => runAgain(`import { ${name} } from '${pkg}'\n${source}`) })) }
  const last = [...source.matchAll(/^(?:const|let|var)\s+([\w$]+)\s*=/gm)].at(-1)?.[1]
  return { headline, node: panel(el('p', {}, REPAIR.silentWhy), last ? main(REPAIR.print(last), { onclick: () => runAgain(`${source}\nconsole.log(${last})`) }) : null) }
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
