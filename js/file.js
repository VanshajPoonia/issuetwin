// Where a bug is filed, and the ready filled page on GitHub. The person reads it and sends it there.
const MOST = 6000
const SHORT = /^(?:github:)?([\w-]+)\/([\w.-]+?)(?:\.git)?(?:#.*)?$/i
const LONG = /^(?:git\+)?(?:https?|git|ssh):\/\/(?:[^@/\s]+@)?(?:www\.)?github\.com\/([\w-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/i
const SCP = /^git@github\.com:([\w-]+)\/([\w.-]+?)(?:\.git)?$/i

const repoOf = text => { const x = typeof text === 'string' ? LONG.exec(text) ?? SCP.exec(text) ?? SHORT.exec(text) : null; return x && !/^\.+$/.test(x[2]) && !/^(?:orgs|users|sponsors)$/i.test(x[1]) ? { owner: x[1], repo: x[2] } : null }
const urlOf = field => typeof field === 'string' ? field : field?.url

// npm's own fields. The issue page wins, because a package can live in one repo and take reports in another.
export const home = meta => repoOf(urlOf(meta.bugs) || urlOf(meta.repository))

// null when the text is too long for an address. Then the page copies it instead.
export function newIssue({ owner, repo }, title, body) {
  const url = `https://github.com/${owner}/${repo}/issues/new?${new URLSearchParams({ title, body })}`
  return url.length > MOST ? null : url
}
export const searchIssues = ({ owner, repo }, words) => `https://github.com/${owner}/${repo}/issues?${new URLSearchParams({ q: `is:issue ${words}` })}`
