import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DEMO_AI_LOG, DEMO_TASKS } from '../../client/src/data/demoData.js'
import { buildSeed, DEFAULT_LOGINS, REPO, runSeed, TEAM_NAME } from '../src/seed/seed.js'

describe('SP-21: what the seed loads', () => {
  const seed = buildSeed()

  it('is our team: four members with their logins, the repository linked, two sprints, the rubric', () => {
    assert.equal(seed.team.name, TEAM_NAME)
    assert.equal(seed.team.repo, REPO)
    assert.deepEqual(seed.members.map((member) => member.name), ['Moncef', 'Ming', 'Anusha', 'Tanzir'])
    assert.deepEqual(seed.members.map((member) => member.login), DEFAULT_LOGINS)
    assert.equal(new Set(seed.members.map((member) => member.login)).size, 4)
    assert.deepEqual(seed.sprints.map((sprint) => [sprint.number, sprint.start, sprint.end]), [
      [1, '2026-11-09', '2026-11-22'],
      [2, '2026-11-23', '2026-12-07'], // Sprint 2 ends on the demo day
    ])
    assert.equal(seed.criteria.length, 5)
  })

  it('carries every task of the demo backlog, and every AI log row points at one of them', () => {
    assert.equal(seed.tasks.length, DEMO_TASKS.length)
    assert.equal(seed.aiLog.length, DEMO_AI_LOG.length)
    const keys = new Set(seed.tasks.map((task) => task.key))
    assert.equal(keys.size, seed.tasks.length) // a task key is never used twice
    assert.ok(seed.aiLog.every((entry) => keys.has(entry.taskKey)))
  })

  it('rejects a login list of the wrong length, and lower-cases the logins', () => {
    assert.throws(() => buildSeed({ logins: ['a', 'b'] }), /4 GitHub logins/)
    assert.deepEqual(buildSeed({ logins: ['A', 'B', 'C', 'D'] }).members.map((member) => member.login), ['a', 'b', 'c', 'd'])
  })
})

// A fake `query`: a SELECT finds nothing, a statement with RETURNING hands back a new id
function fakeDatabase({ existing = false } = {}) {
  const calls = []
  let id = 100
  const query = async (sql, params = []) => {
    calls.push({ sql, params })
    if (/^\s*SELECT id FROM (course|team)/.test(sql)) return existing ? [{ id: 1 }] : []
    return /RETURNING/.test(sql) ? [{ id: ++id }] : []
  }
  return { calls, query }
}

describe('SP-21: loading the seed', () => {
  it('writes the whole team with parameters only, and every write is an upsert', async () => {
    const { calls, query } = fakeDatabase()
    const seed = buildSeed()
    const result = await runSeed(query, seed, { inviteCode: 'TESTCODE' })

    assert.equal(result.members, 4)
    assert.equal(result.sprints, 2)
    assert.equal(result.tasks, DEMO_TASKS.length)
    assert.equal(result.aiRowsAdded, DEMO_AI_LOG.length)
    const inserts = calls.filter((call) => /^\s*INSERT/.test(call.sql))
    assert.ok(inserts.length > 0)
    const plain = inserts.filter((call) => !/ON CONFLICT|WHERE NOT EXISTS|INTO course|INTO team \(/.test(call.sql))
    assert.deepEqual(plain, []) // only the first insert of a course and of a team is not an upsert (it is guarded by a SELECT)
    assert.ok(calls.every((call) => !/SprintProof|sherpa-debug|SP-\d/.test(call.sql))) // values are parameters, not SQL text
    const team = calls.find((call) => /INSERT INTO team \(/.test(call.sql))
    assert.deepEqual(team.params.slice(1), [TEAM_NAME, REPO, 'TESTCODE'])
  })

  it('on a second run updates the team it finds instead of creating another', async () => {
    const { calls, query } = fakeDatabase({ existing: true })
    await runSeed(query, buildSeed())

    assert.equal(calls.some((call) => /INSERT INTO team \(/.test(call.sql)), false)
    assert.equal(calls.some((call) => /INSERT INTO course/.test(call.sql)), false)
    assert.ok(calls.some((call) => /UPDATE team SET repo/.test(call.sql)))
  })

  it('gives each task its sprint, its assignee and its rubric links', async () => {
    const { calls, query } = fakeDatabase()
    const result = await runSeed(query, buildSeed())

    const tasks = calls.filter((call) => /INSERT INTO task \(/.test(call.sql))
    assert.equal(tasks.length, DEMO_TASKS.length)
    assert.ok(tasks.every((call) => call.params[0] === result.teamId
      && call.params[2] !== undefined
      && call.params[3] !== undefined))
    assert.ok(tasks.every((call) => call.sql.includes('ON CONFLICT (team_id, key)')))
    const links = calls.filter((call) => /INSERT INTO task_criterion/.test(call.sql))
    assert.equal(links.length, DEMO_TASKS.reduce((sum, task) => sum + task.criteria.length, 0))
  })
})
