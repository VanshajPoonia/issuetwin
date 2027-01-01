import { test } from 'node:test'
import assert from 'node:assert/strict'
import { home, newIssue, searchIssues } from '../js/file.js'

const at = (owner, repo) => ({ owner, repo })

test('the repo comes from npm in every form npm really holds', () => {
  const forms = [
    [{ repository: 'https://github.com/date-fns/date-fns' }, at('date-fns', 'date-fns')],
    [{ repository: { url: 'vercel/next.js' } }, at('vercel', 'next.js')],
    [{ repository: { url: 'github:moment/moment' } }, at('moment', 'moment')],
    [{ repository: { url: 'git://github.com/ramda/ramda.git' } }, at('ramda', 'ramda')],
    [{ repository: { url: 'git+ssh://git@github.com/a/b.git' } }, at('a', 'b')],
    [{ repository: { url: 'git@github.com:a/b.git' } }, at('a', 'b')],
    [{ bugs: { url: 'https://github.com/babel/babel/issues?q=is%3Aissue' } }, at('babel', 'babel')],
    [{ bugs: 'https://github.com/reports/here/issues', repository: 'github:code/there' }, at('reports', 'here')],
    [{ bugs: { email: 'a@b.c' }, repository: { url: 'https://github.com/a/b/tree/main/packages/c' } }, at('a', 'b')]
  ]
  for (const [meta, want] of forms) assert.deepEqual(home(meta), want, JSON.stringify(meta))
})

test('no other host is ever offered', () => {
  for (const url of ['https://gitlab.com/a/b', 'https://github.com.evil.example/a/b', 'https://evil.example/github.com/a/b', 'https://evil.example@evil.example/a/b', 'javascript:alert(1)//github.com/a/b', 'data:text/html,x', 'gist:11081aaa281', 'gitlab:a/b', '', null, 7, '../..', 'a/b/c']) {
    assert.equal(home({ bugs: url, repository: { url } }), null, String(url))
  }
  assert.equal(home({}), null)
  assert.equal(home({ bugs: 'https://gitlab.com/a/b/-/issues', repository: 'https://github.com/mirror/b' }), null, 'a mirror does not take the reports')
  assert.equal(home({ bugs: 'https://github.com/orgs/a/discussions' }), null, 'a page of GitHub is not a repo')
})

test('the new issue link holds the text whole or is not made', () => {
  const body = 'a&b=c#d\n```js\n"é 👍"\n```', url = new URL(newIssue(at('a', 'b'), 'Works in 1 & 2', body))
  assert.deepEqual([url.origin, url.pathname, url.searchParams.get('title'), url.searchParams.get('body')], ['https://github.com', '/a/b/issues/new', 'Works in 1 & 2', body])
  assert.equal(newIssue(at('a', 'b'), 't', 'x'.repeat(6000)), null)
  assert.equal(new URL(searchIssues(at('a', 'b'), 'pick')).searchParams.get('q'), 'is:issue pick')
})
