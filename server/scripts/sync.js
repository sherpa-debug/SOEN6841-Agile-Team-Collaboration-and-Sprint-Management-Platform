// One GitHub sync pass over every team that has a repository linked (SP-9, SP-21). Run by hand with
// `npm run sync`, or every 15 minutes by .github/workflows/sync.yml.
//
//   Needs DATABASE_URL and GITHUB_TOKEN (a read-only token, or the GITHUB_TOKEN of a workflow run).
//   Exits 1 when a team's sync fails, so a failed run shows up red in the Actions tab.
import { closeDatabase, query } from '../src/database.js'
import { createGitHubClient } from '../src/sync/github.js'
import { createPgStore } from '../src/sync/pg-store.js'
import { syncAllTeams } from '../src/sync/sync.js'

if (!process.env.DATABASE_URL || !process.env.GITHUB_TOKEN) {
  console.error('Set DATABASE_URL and GITHUB_TOKEN, then run the sync again.')
  process.exit(2)
}

let code = 0
try {
  const results = await syncAllTeams({ store: createPgStore(query), github: createGitHubClient({ token: process.env.GITHUB_TOKEN }) })
  if (results.length === 0) console.log('No team has a repository linked yet. Run `npm run seed`, or set the repository in Team settings.')
  if (results.some((result) => !result.ok)) code = 1
} catch (error) {
  console.error(`Sync failed: ${error.message}`)
  code = 1
} finally {
  await closeDatabase()
}
process.exit(code)
