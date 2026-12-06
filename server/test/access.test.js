// Server role checks (NFR3, T7, T12) and GET /api/teams for TAs and instructors (FR7, SP-12)
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import express from 'express'
import { createAccessToken, createSessionCookie } from '../src/auth/session.js'
import {
  authorize,
  canRead,
  canWrite,
  checkTeamAccess,
  hasSecrets,
  readSession,
  stripSecrets,
} from '../src/auth/access.js'
import { createTeamsRouter } from '../src/routes/teams.js'
import { createTeamDataRouter } from '../src/routes/team-data.js'

const secret = 'a-test-session-secret-with-more-than-32-characters'

const student = { githubId: '101', login: 'ming-dev', role: 'student', team: { id: '1', name: 'SprintProof Team' } }
const outsider = { githubId: '102', login: 'alpha-dev', role: 'student', team: { id: '2', name: 'Team Alpha' } }
const loner = { githubId: '103', login: 'new-dev', role: 'student', team: null }
const ta = { githubId: '201', login: 'the-ta', role: 'ta', team: { id: '*', name: 'All teams' } }
const instructor = { githubId: '202', login: 'the-prof', role: 'instructor', team: { id: '*', name: 'All teams' } }
const stranger = { githubId: '301', login: 'mallory', role: 'admin', team: null }

test('bearer sessions pass through the same server-side role checks as cookie sessions', () => {
  const token = createAccessToken({ uid: '11', ...student }, secret)
  const session = readSession({ headers: { authorization: `Bearer ${token}` } }, secret)

  assert.equal(session.githubId, student.githubId)
  assert.equal(authorize(session, { action: 'update', teamId: '1' }).ok, true)
  assert.equal(authorize(session, { action: 'update', teamId: '2' }).ok, false)
})

const TEAMS = [
  { id: '1', course_id: '1', name: 'SprintProof Team', repo: 'sherpa-debug/sprintproof', invite_code: 'SECRET-1' },
  { id: '2', course_id: '1', name: 'Team Alpha', repo: null, invite_code: 'SECRET-2' },
]
const MEMBERSHIP = { 101: { teamId: '1', userId: '11' }, 102: { teamId: '2', userId: '21' } }

// A stand-in for the pg pool that answers the few queries these routes send
function fakePool({ fail = false } = {}) {
  const calls = []
  return {
    calls,
    async query(sql, params = []) {
      calls.push({ sql, params })
      if (fail) throw new Error('database is down')
      if (/FROM app_user u\s+JOIN team_member/.test(sql)) {
        const member = MEMBERSHIP[params[0]]
        const team = member && TEAMS.find((row) => row.id === member.teamId)
        if (!team) return { rows: [], rowCount: 0 }
        const { invite_code: _code, ...safe } = team
        return { rows: [{ ...safe, user_id: member.userId }], rowCount: 1 }
      }
      if (/FROM team WHERE id = \$1/.test(sql)) {
        const team = TEAMS.find((row) => row.id === String(params[0]))
        if (!team) return { rows: [], rowCount: 0 }
        const { invite_code: _code, ...safe } = team
        return { rows: [safe], rowCount: 1 }
      }
      if (/FROM team t\s+LEFT JOIN team_member/.test(sql)) {
        // what a careless query could return: the invite code must still never reach the browser
        const rows = TEAMS.map(({ course_id: _course, ...team }) => ({ ...team, memberCount: team.id === '1' ? 4 : 1 }))
        return { rows, rowCount: rows.length }
      }
      return { rows: [], rowCount: 0 }
    },
  }
}

describe('T12: students reach only their own team (server)', () => {
  test('a student reads and writes their own team', () => {
    assert.ok(canRead(student, '1'))
    assert.ok(canWrite(student, '1'))
    assert.ok(canRead(student, 1), 'numeric and string ids compare equal')
  })

  test('a student gets 403 on another team, for every action', () => {
    for (const action of ['read', 'create', 'update', 'delete']) {
      assert.deepEqual(authorize(student, { action, teamId: '2' }).status, 403)
    }
  })

  test('the team from the database wins over the one in the cookie', () => {
    assert.equal(authorize(student, { action: 'read', teamId: '2', ownTeamId: '2' }).ok, true)
    assert.equal(authorize(student, { action: 'read', teamId: '1', ownTeamId: '2' }).ok, false)
    assert.equal(authorize(student, { action: 'read', teamId: '1', ownTeamId: null }).status, 403)
  })

  test('no session is 401; an unknown role or action is 403', () => {
    assert.equal(authorize(null, { action: 'read', teamId: '1' }).status, 401)
    assert.equal(authorize({ login: 'x' }, { action: 'read', teamId: '1' }).status, 401)
    assert.equal(authorize(stranger, { action: 'read', teamId: '1' }).status, 403)
    assert.equal(authorize(student, { action: 'export', teamId: '1' }).status, 403)
  })

  test('tokens and invite codes are stripped from anything sent to the browser', () => {
    const value = { team: { id: 1, invite_code: 'X' }, users: [{ login: 'a', accessToken: 't', nested: { client_secret: 's' } }] }
    assert.ok(hasSecrets(value))
    assert.deepEqual(stripSecrets(value), { team: { id: 1 }, users: [{ login: 'a', nested: {} }] })
    assert.equal(hasSecrets(stripSecrets(value)), false)
  })
})

describe('T7: TAs and instructors can only read (server)', () => {
  test('staff read any team', () => {
    for (const session of [ta, instructor]) {
      assert.ok(canRead(session, '1'))
      assert.ok(canRead(session, '2'))
    }
  })

  test('staff get 403 on create, update and delete', () => {
    for (const session of [ta, instructor]) {
      for (const action of ['create', 'update', 'delete']) {
        assert.equal(authorize(session, { action, teamId: '1' }).status, 403)
      }
      assert.equal(canWrite(session, '1'), false)
    }
  })
})

describe('checkTeamAccess: the team a request works on', () => {
  test('a student gets their own team and their user id', async () => {
    const access = await checkTeamAccess(fakePool(), student, { action: 'update' })
    assert.equal(access.ok, true)
    assert.equal(access.team.id, '1')
    assert.equal(access.userId, '11')
  })

  test('a student asking for another team with ?team= gets 403', async () => {
    const access = await checkTeamAccess(fakePool(), student, { action: 'read', teamId: '2' })
    assert.deepEqual([access.ok, access.status], [false, 403])
  })

  test('a stale cookie does not help: the database decides the team', async () => {
    const forged = { ...outsider, team: { id: '1', name: 'SprintProof Team' } }
    const access = await checkTeamAccess(fakePool(), forged, { action: 'read', teamId: '1' })
    assert.equal(access.status, 403)
  })

  test('a student with no team gets 403', async () => {
    const access = await checkTeamAccess(fakePool(), loner, { action: 'read' })
    assert.equal(access.status, 403)
    assert.match(access.error, /Join a team/)
  })

  test('staff read a team they name, get 400 without one and 404 for a missing one', async () => {
    const read = await checkTeamAccess(fakePool(), ta, { action: 'read', teamId: '2' })
    assert.deepEqual([read.ok, read.team.name, read.userId], [true, 'Team Alpha', null])
    assert.equal((await checkTeamAccess(fakePool(), ta, { action: 'read' })).status, 400)
    assert.equal((await checkTeamAccess(fakePool(), ta, { action: 'read', teamId: 'abc' })).status, 400)
    assert.equal((await checkTeamAccess(fakePool(), ta, { action: 'read', teamId: '99' })).status, 404)
  })

  test('staff writes are refused before the database is asked', async () => {
    const pool = fakePool()
    const access = await checkTeamAccess(pool, instructor, { action: 'update', teamId: '1' })
    assert.equal(access.status, 403)
    assert.equal(pool.calls.length, 0)
  })
})

describe('GET /api/teams and the team data routes over HTTP', () => {
  let server
  let baseUrl
  let pool

  const cookieFor = (session) => createSessionCookie(session, secret, false).split(';')[0]
  const get = (path, session) => fetch(`${baseUrl}${path}`, { headers: session ? { cookie: cookieFor(session) } : {} })

  before(async () => {
    pool = fakePool()
    const env = { SESSION_SECRET: secret }
    const app = express()
    app.use(express.json())
    app.use('/api', createTeamsRouter({ pool, env }))
    app.use('/api', createTeamDataRouter({ pool, env }))
    app.use((error, _request, response, _next) => response.status(500).json({ error: error.message }))
    server = app.listen(0)
    await new Promise((resolve) => server.once('listening', resolve))
    baseUrl = `http://127.0.0.1:${server.address().port}`
  })

  after(async () => {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
  })

  test('401 without a session', async () => {
    const response = await get('/api/teams')
    assert.equal(response.status, 401)
    assert.ok((await response.json()).error)
  })

  test('403 for a student and for an unknown role', async () => {
    for (const session of [student, stranger]) {
      const response = await get('/api/teams', session)
      assert.equal(response.status, 403)
      assert.equal((await response.json()).error, 'Only teaching staff can view all teams.')
    }
  })

  test('a tampered cookie is treated as no session', async () => {
    const cookie = cookieFor({ ...student, role: 'ta' }).slice(0, -2) + 'xx'
    const response = await fetch(`${baseUrl}/api/teams`, { headers: { cookie } })
    assert.equal(response.status, 401)
  })

  test('TAs and instructors get every team, without invite codes', async () => {
    for (const session of [ta, instructor]) {
      const response = await get('/api/teams', session)
      assert.equal(response.status, 200)
      const body = await response.json()
      assert.deepEqual(body, {
        teams: [
          { id: '1', name: 'SprintProof Team', repo: 'sherpa-debug/sprintproof', memberCount: 4 },
          { id: '2', name: 'Team Alpha', repo: null, memberCount: 1 },
        ],
      })
      assert.equal(hasSecrets(body), false)
    }
  })

  test('a database failure is a 500, not a crash', async () => {
    const app = express()
    app.use('/api', createTeamsRouter({ pool: fakePool({ fail: true }), env: { SESSION_SECRET: secret } }))
    app.use((_error, _request, response, _next) => response.status(500).json({ error: 'Internal server error' }))
    const failing = app.listen(0)
    await new Promise((resolve) => failing.once('listening', resolve))
    try {
      const response = await fetch(`http://127.0.0.1:${failing.address().port}/api/teams`, {
        headers: { cookie: cookieFor(ta) },
      })
      assert.equal(response.status, 500)
    } finally {
      await new Promise((resolve) => failing.close(resolve))
    }
  })

  test('a student cannot load another team with ?team= (T12)', async () => {
    const response = await get('/api/team-data?team=2', student)
    assert.equal(response.status, 403)
  })

  test('a TA must name a team to load (400) and gets 404 for a missing one', async () => {
    assert.equal((await get('/api/team-data', ta)).status, 400)
    assert.equal((await get('/api/team-data?team=99', ta)).status, 404)
  })

  test('staff get 403 on every change (T7)', async () => {
    const send = (method, path, body) => fetch(`${baseUrl}${path}`, {
      method,
      headers: { cookie: cookieFor(ta), 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
    })
    const changes = [
      ['PATCH', '/api/teams/current', { repo: 'a/b' }],
      ['POST', '/api/sprints', { start: '2026-12-08', end: '2026-12-20' }],
      ['POST', '/api/tasks', { title: 'x', type: 'Design', points: 1 }],
      ['PATCH', '/api/tasks/SP-1', { status: 'done' }],
      ['PUT', '/api/criteria', { criteria: [] }],
      ['POST', '/api/ai-log', { taskKey: 'SP-1', tool: 'Claude', purpose: 'x' }],
      ['DELETE', '/api/ai-log/1'],
      ['PUT', '/api/checkins', { sprintId: 1, submit: false, entries: [] }],
    ]
    for (const [method, path, body] of changes) {
      const response = await send(method, path, body)
      assert.equal(response.status, 403, `${method} ${path}`)
      assert.equal((await response.json()).error, 'TAs and instructors have read-only access.')
    }
  })
})
