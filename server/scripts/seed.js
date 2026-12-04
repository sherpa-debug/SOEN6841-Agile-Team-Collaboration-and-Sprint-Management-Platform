// Sets up the tables if they are missing (db/schema.sql, db/sync_state.sql: both safe to run again, and
// schema.sql also adds the pull request title and branch columns), then loads our team into the database (SP-21): the four members, Sprint 1 and Sprint 2, the rubric, the
// tasks and the AI log, with the team's repository linked so the sync has something to read.
//
//   cd server && npm run seed            (needs DATABASE_URL, from .env or the environment)
//
// Optional: SEED_REPO=owner/name, and SEED_LOGINS="login1,login2,login3,login4" (Moncef, Ming,
// Anusha, Tanzir) if a GitHub login in src/seed/seed.js is wrong. Safe to run again.
import { readFileSync } from 'node:fs'
import { closeDatabase, getDatabasePool } from '../src/database.js'
import { buildSeed, DEFAULT_LOGINS, REPO, runSeed } from '../src/seed/seed.js'

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Put it in server/.env or the environment, then run this again.')
  process.exit(2)
}

const seed = buildSeed({
  repo: process.env.SEED_REPO || REPO,
  logins: process.env.SEED_LOGINS ? process.env.SEED_LOGINS.split(',') : DEFAULT_LOGINS,
})

const client = await getDatabasePool().connect()
let failed = false
try {
  // Each file wraps itself in its own transaction, so run them before the seed's own one
  for (const file of ['schema.sql', 'sync_state.sql']) {
    await client.query(readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8'))
  }
  console.log('Tables are in place.')
  await client.query('BEGIN')
  const result = await runSeed(async (sql, params) => (await client.query(sql, params)).rows, seed)
  await client.query('COMMIT')
  console.log(`Seeded team ${result.teamId} (${result.repo}): ${result.members} members, ${result.sprints} sprints, ${result.tasks} tasks, ${result.aiRowsAdded} new AI log rows.`)
  console.log(`Members sign in with GitHub as: ${seed.members.map((member) => `${member.name} = ${member.login}`).join(', ')}`)
} catch (error) {
  failed = true
  await client.query('ROLLBACK').catch(() => {})
  console.error(`Seed failed, nothing was saved: ${error.message}`)
} finally {
  client.release()
  await closeDatabase()
}
process.exit(failed ? 1 : 0)
