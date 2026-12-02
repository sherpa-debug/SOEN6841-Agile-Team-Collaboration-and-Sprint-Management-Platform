// Writes src/data/demoWork.js: a snapshot of the real commits and merged pull requests on main,
// for demo mode (when the API is not running). Run it from the client folder:
//   node scripts/github-snapshot.mjs
// Run `git pull` first so the snapshot includes everyone's latest work.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const REF = process.argv[2] || 'HEAD'
const OUT = new URL('../src/data/demoWork.js', import.meta.url)

// Git author -> member id in src/data/sampleData.js. The .mailmap file already maps commits
// made with AI on a teammate's behalf to that teammate.
const AUTHORS = [
  { id: 1, match: /moncef/i },
  { id: 2, match: /zxm14|ming/i },
  { id: 3, match: /anusha|sherpa-debug/i },
  { id: 4, match: /tanzir|siphant/i },
]
const authorId = (name, email) => AUTHORS.find((a) => a.match.test(name) || a.match.test(email))?.id ?? null

const SEP = '\x1f'
const END = '\x1e'
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
const records = (text) => text.split(END).map((r) => r.replace(/^\n/, '')).filter(Boolean)

// Merged pull requests: "Merge pull request #12 from owner/branch", the PR title on the next line
const pullRequests = []
const prOfCommit = new Map()
for (const record of records(git('log', REF, '--merges', '--use-mailmap', `--format=%H${SEP}%ad${SEP}%s${SEP}%b${END}`, '--date=format-local:%Y-%m-%dT%H:%M'))) {
  const [sha, date, subject, body] = record.split(SEP)
  const match = /^Merge pull request #(\d+) from [^/]+\/(.+)$/.exec(subject)
  if (!match) continue
  const number = Number(match[1])
  const [name, email] = git('log', '-1', '--use-mailmap', `--format=%aN${SEP}%aE`, `${sha}^2`).trim().split(SEP)
  const title = body.split('\n').map((line) => line.trim()).find(Boolean) || match[2]
  pullRequests.push({ number, authorId: authorId(name, email), title, branch: match[2], date })
  for (const commit of git('rev-list', `${sha}^1..${sha}^2`).split('\n').filter(Boolean)) {
    if (!prOfCommit.has(commit)) prOfCommit.set(commit, number)
  }
}

const commits = records(git('log', REF, '--no-merges', '--use-mailmap', `--format=%H${SEP}%aN${SEP}%aE${SEP}%ad${SEP}%s${END}`, '--date=format-local:%Y-%m-%dT%H:%M'))
  .map((record) => {
    const [sha, name, email, date, message] = record.split(SEP)
    const commit = { sha: sha.slice(0, 10), authorId: authorId(name, email), message, date }
    if (prOfCommit.has(sha)) commit.prNumber = prOfCommit.get(sha)
    return commit
  })
  .filter((c) => c.authorId != null)

const byDate = (a, b) => a.date.localeCompare(b.date)
commits.sort(byDate)
pullRequests.sort(byDate)
const day = new Date().toLocaleDateString('en-CA')
const rows = (list) => list.map((item) => `  ${JSON.stringify(item)},`).join('\n')

writeFileSync(
  OUT,
  `// Snapshot of the real commits and merged pull requests on main, taken ${day} with
// scripts/github-snapshot.mjs (do not edit by hand: run the script again). Demo mode shows it
// when the API is not running. authorId matches MEMBERS in sampleData.js.

export const SNAPSHOT_DATE = '${day}'

export const DEMO_COMMITS = [
${rows(commits)}
]

export const DEMO_PULL_REQUESTS = [
${rows(pullRequests)}
]
`,
)
console.log(`Wrote ${commits.length} commits and ${pullRequests.length} pull requests (snapshot of ${day}).`)
