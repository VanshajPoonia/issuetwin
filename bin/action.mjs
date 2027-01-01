#!/usr/bin/env node
// Runs the code of one issue and writes one comment. The issue is a stranger's text: it is read from the
// event file, never from a script, and never printed in the log, where a line can be a command to the runner.
import { readFileSync } from 'node:fs'
import { check } from '../tools/run.mjs'
import { ACTION, MOST_CODE, TOO_BIG, comment, mark } from '../tools/say.mjs'
import { fenced, best } from '../js/paste.js'
import { goodName } from '../js/imports.js'

const AUTHOR = 'github-actions[bot]'
const env = process.env, token = env.GITHUB_TOKEN
delete env.GITHUB_TOKEN

async function api(method, path, body) {
  const response = await fetch(`${env.GITHUB_API_URL || 'https://api.github.com'}${path}`, {
    method, redirect: 'error', signal: AbortSignal.timeout(20000), body: body && JSON.stringify(body),
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'issuetwin' }
  })
  if (!response.ok) throw Object.assign(Error('refused'), { status: response.status })
  return response.json()
}

// Our comment from before: the mark on top and written by the Action itself, so nobody else's is written over.
async function earlier(path, top) {
  for (let page = 1; page <= 30; page++) {
    const list = await api('GET', `${path}?per_page=100&page=${page}`)
    const found = list.find(c => c.user?.login === AUTHOR && c.body?.startsWith(top))
    if (found || list.length < 100) return found
  }
}

function wrong(why) {
  console.error(why)
  return 2
}

// The run for the fenced code of the issue, with what the comment says about that code.
async function answer(body, pkg, releases) {
  const none = headline => ({ result: { end: 'input', headline, lines: [], answers: [], couldNotRun: [], link: null }, code: null })
  if (body.length > MOST_CODE) return none(TOO_BIG)
  const pieces = fenced(body)
  if (!pieces.length) return none(ACTION.noCode)
  const at = best(pieces, pkg), { code } = pieces[at]
  return { result: await check({ pkg, code, releases }), code, at, pieces: pieces.length }
}

// Gives the exit code of the step. Whatever the releases answered, a written comment is a step that worked.
async function main() {
  const pkg = env.ISSUETWIN_PACKAGE?.trim() ?? '', releases = env.ISSUETWIN_RELEASES?.trim() || 'newest'
  if (!goodName(pkg) || !/^(newest|all|\d{1,6})$/.test(releases)) return wrong(ACTION.config)
  const { issue } = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'))
  if (!Number.isInteger(issue?.number) || !/^[\w.-]+\/[\w.-]+$/.test(env.GITHUB_REPOSITORY)) return wrong(ACTION.event)

  const { result, ...about } = await answer(issue.body ?? '', pkg, releases)
  // A lost line or a missing browser says nothing about the bug, so an older comment stays.
  if (!['done', 'unsure', 'input'].includes(result.end)) return console.error(`${ACTION.quiet} (${result.end})`), 3

  const repo = `/repos/${env.GITHUB_REPOSITORY}/issues`, path = `${repo}/${issue.number}/comments`, body = comment(result, { pkg, ...about })
  const old = await earlier(path, mark(pkg))
  await (old ? api('PATCH', `${repo}/comments/${Number(old.id)}`, { body }) : api('POST', path, { body }))
  console.log(ACTION.done(issue.number))
  return 0
}

process.exitCode = await main().catch(e => {
  console.error(e.status ? ACTION.refused(Number(e.status)) : ACTION.failed)
  return 3
})
