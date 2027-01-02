# IssueTwin

Which release broke it? Paste code that uses an npm package. It runs on the releases you pick, right in your browser.

**Try it: https://issuetwin.pages.dev**

![A real lodash bug in its jars](img/preview.png)

## What it does

- **Start from the issue.** Paste the link of a public GitHub issue. One press reads its code. You read it and a second press runs it. Change `github.com` in the address of an issue to `issuetwin.pages.dev` and it opens here. There is a bookmark to drag and a button for a README. Code that says true or false can also give a test file.
- **Find the release.** Paste your code or a whole issue. See every different answer and say which one is the bug. Then you know since when it is there and if it is gone.
- **File it.** If the bug is alive in the newest release you get a filled issue for the right repo. You read it and send it yourself. If the bug is gone you get the install command.
- **My project.** Paste a lockfile or `package.json`. We load both releases of each package you depend on, 60 at most, and list the names that are gone. Paste a file of your code to see which of them your import lines ask for. We also compare it with our list of [known bugs](https://issuetwin.pages.dev/bugs/).
- **One package by hand.** Write what must stay true. See if the new version breaks it.

## Run it

```
npm start
```

Then open http://127.0.0.1:8940/. There is nothing to install and nothing to build.

## In your tools

The same engine and the same closed box, in the Chrome that is already on your computer. No release is ever installed or run in Node.

It is not on npm. It needs Node 20 or newer and Chrome.

```
git clone https://github.com/VanshajPoonia/issuetwin
cd issuetwin
node bin/issuetwin.mjs lodash bug.js
```

`bug.js` holds the code you would paste on the page. Use `-` to read it from stdin.

```
node bin/issuetwin.mjs lodash bug.js --releases all
node bin/issuetwin.mjs lodash bug.js --from 4.16.6
cat bug.js | node bin/issuetwin.mjs lodash - --json
```

Without `--releases` it runs the newest major. `--from` runs every release from that one up to the newest. The link opens the whole major, so the page can tell a longer story. It prints the headline, one line for each answer and the link to the page. `--json` prints one object. Wrong arguments or a file we can't read give only a line on stderr. [llms.txt](llms.txt) shows its fields.

| Exit | What it means |
| --- | --- |
| 0 | No bug in the newest release you asked for, or the same answer everywhere |
| 1 | The bug is alive, or the answer changed |
| 2 | Wrong input, or code that gives nothing to compare |
| 3 | We can't tell. No Chrome, no connection, ten minutes passed or a release that matters could not run |

Code that gives true or false names the bug itself and false is the bug. Code which is false in every release counts as the same answer and ends with 0. The page asks you about it but the command can't.

Set `CHROME_PATH` to use another browser. Edge and Brave are looked for too.

### On GitHub

A maintainer can run the code of an issue by adding a label. The Action reads the first fenced code that imports the package, else the longest one. Comments under the issue are not read. It writes one comment and changes that comment on the next run. **Read the code before you add the label.** Code inside a hidden comment of the issue is not taken. Other tricks to hide text may exist, so look at the issue as its author would edit it. The comment shows the code that ran, and it ran in the closed box.

```yaml
on: { issues: { types: [labeled] } }
permissions: { issues: write }
jobs:
  issuetwin:
    if: github.event.label.name == 'issuetwin'
    concurrency: issuetwin-${{ github.event.issue.number }}
    runs-on: ubuntu-latest
    steps: [{ uses: VanshajPoonia/issuetwin@FULL_COMMIT_ID, with: { package: lodash } }]
```

Put a full commit id in place of `FULL_COMMIT_ID`. `releases` can be `all` or one major.

### What is tried

The command ran on a Mac with Node 26 and Chrome. The tests also pass on Node 24. The Action ran on GitHub's `ubuntu-latest` on 2 January 2027, on one test issue. The command on other Linux systems, Windows, Edge, Brave and Node 20 are not tried.

## The closed box

Your code runs in a sandboxed frame with no origin. Each release gets a fresh worker. The code has no storage and no cookies. It cannot reach the host of this page. It can still ask jsDelivr for packages.

`box.html` must not get `'self'` back in its `script-src`. With it pasted code could send requests to our own host. The box test catches that.

## What the box does not stop

- Code can lie about its own result.
- It can use a lot of memory for 2 seconds. The package itself gets up to 20 seconds to load.
- Releases of one run can hear each other through `BroadcastChannel`. This only matters if the pasted code listens. Such code could lie about its result anyway.
- Code which gives the same answer twice by chance still gets a story.

Only run code you have read.

## Limits

- Only packages that run in a browser. No TypeScript. One package at a time. Parts of it such as `dayjs/plugin/utc` work.
- A package can bring other packages along. Those are always the newest fitting ones.
- Only tried in Chrome. Safari and Firefox are not tried. A real phone with little memory is not tried either.

## Known bugs

Each checked bug has its own page under `/bugs/`. It is plain HTML without any script, written by `tools/pages.mjs`. `npm start` shows the pages too.

## Add a bug

1. Add one object to `bugs/list.json`. Its `id` becomes the address of its page, so use only small letters, digits and `-`.
2. Run `npm run confirm`.
3. Run `npm run pictures`. It draws the picture of each new or changed bug page.
4. Commit what changed in `bugs` and `img/bugs`.

Run it again before every publish. If an old release changed its answer the command stops. `npm run confirm -- --accept` keeps the new answers. A package that left npm keeps the answers of the last run and its page says so.

## Tests

`npm test` needs no network.

`npm run browser` needs Chrome and Playwright. It never opens a window. Run `npm install --no-save @playwright/test` first, or set `PLAYWRIGHT_FROM` to a `package.json` that can load it. Stop `npm start` before, because both use port 8940. The parts are `box`, `replies`, `paste`, `proof`, `cases`, `share`, `project`, `uses`, `first`, `sample`, `issue`, `pages`, `ui`, `live` and `command`. Name some to run only those:

```
npm run browser -- box cases
```

Only the `live`, `ui` and `command` parts talk to npm and jsDelivr.

## Before publishing

`npm run site` puts the files for the web in `site/` and writes a page for each bug in `bugs/checked.json`, with `sitemap.xml` and `robots.txt`. The host has to send what `_headers` says. Cloudflare Pages reads that file by itself.

## Licence

MIT for the code. The Onest font is under the SIL Open Font License.
