import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import express from 'express'
import { createAuthRouter } from '../src/routes/auth.js'
import {
  createOAuthStateCookie,
  createAccessToken,
  createSessionCookie,
  hashInviteCode,
  normalizeInviteCode,
  readOAuthStateCookie,
  readAccessToken,
  readSessionCookie,
} from '../src/auth/session.js'

const secret = 'a-test-session-secret-with-more-than-32-characters'

test('signed sessions round-trip and reject tampering and expiration', () => {
  const session = {
    githubId: '42',
    login: 'octocat',
    name: 'Octocat',
    avatarUrl: null,
    role: 'student',
    team: { id: '7', name: 'Sprint team' },
  }
  const cookie = createSessionCookie(session, secret, false, 1_000)
  const token = cookie.split(';')[0].split('=')[1]

  assert.deepEqual(readSessionCookie(token, secret, 1_001), session)
  assert.equal(readSessionCookie(`${token.slice(0, -1)}x`, secret, 1_001), null)
  assert.equal(readSessionCookie(token, secret, 8 * 24 * 60 * 60 * 1000), null)
  assert.match(cookie, /HttpOnly/)
  assert.match(cookie, /SameSite=Lax/)
  assert.match(createSessionCookie(session, secret, true, 1_000, 'None'), /SameSite=None/)
})

test('OAuth state is signed and invitation codes normalize before hashing', () => {
  const state = createOAuthStateCookie('/?invite=ABC123', secret, false)
  const token = state.cookie.split(';')[0].split('=')[1]

  assert.equal(readOAuthStateCookie(token, secret).state, state.state)
  assert.equal(readOAuthStateCookie(`${token.slice(0, -1)}x`, secret), null)
  const code = 'a1b2c3'.repeat(8)
  assert.equal(normalizeInviteCode(' A1-B2_C3 '.repeat(8)), code.toUpperCase())
  assert.equal(hashInviteCode(code), hashInviteCode(code.toUpperCase()))
  assert.notEqual(hashInviteCode(code), code)
})

test('bearer access tokens carry signed user sessions and reject tampering', () => {
  const session = {
    uid: '11',
    githubId: '42',
    login: 'octocat',
    role: 'student',
    team: null,
  }
  const token = createAccessToken(session, secret)
  const request = { headers: { authorization: `Bearer ${token}` } }

  assert.deepEqual(readAccessToken(request, secret), {
    ...session,
    name: 'octocat',
    avatarUrl: null,
  })
  assert.equal(readAccessToken({ headers: { authorization: `Bearer ${token}tampered` } }, secret), null)
  assert.equal(readAccessToken(request, 'a-different-secret-with-more-than-32-characters'), null)
})

let server
let baseUrl

before(async () => {
  const app = express()
  app.use(express.json())
  app.use('/api', createAuthRouter({
    pool: {},
    env: { SESSION_SECRET: secret, OAUTH_CLIENT_ID: 'test-client-id' },
  }))
  server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()))
  })
})

test('GitHub login redirects with a state token and an HttpOnly state cookie', async () => {
  const response = await fetch(`${baseUrl}/api/auth/github?returnTo=%2F%3Finvite%3DABC123`, {
    redirect: 'manual',
  })
  const location = new URL(response.headers.get('location'))

  assert.equal(response.status, 302)
  assert.equal(location.origin, 'https://github.com')
  assert.equal(location.pathname, '/login/oauth/authorize')
  assert.equal(location.searchParams.get('client_id'), 'test-client-id')
  assert.equal(location.searchParams.get('redirect_uri'), `${baseUrl}/api/auth/callback`)
  assert.ok(location.searchParams.get('state'))
  assert.match(response.headers.get('set-cookie'), /HttpOnly/)
})

test('OAuth uses the API callback and redirects back to the Pages base path', async (t) => {
  const app = express()
  app.use('/api', createAuthRouter({
    pool: {},
    env: {
      SESSION_SECRET: secret,
      OAUTH_CLIENT_ID: 'test-client-id',
      API_ORIGIN: 'https://sprintproof-api.onrender.com',
      CLIENT_ORIGIN: 'https://sherpa-debug.github.io',
      CLIENT_BASE_PATH: '/SOEN6841-Agile-Team-Collaboration-and-Sprint-Management-Platform/',
    },
  }))
  const configuredServer = app.listen(0)
  await new Promise((resolve) => configuredServer.once('listening', resolve))
  const configuredBaseUrl = `http://127.0.0.1:${configuredServer.address().port}`

  try {
    const login = await fetch(`${configuredBaseUrl}/api/auth/github`, { redirect: 'manual' })
    const authorizeUrl = new URL(login.headers.get('location'))
    assert.equal(
      authorizeUrl.searchParams.get('redirect_uri'),
      'https://sprintproof-api.onrender.com/api/auth/callback',
    )

    const failedCallback = await fetch(`${configuredBaseUrl}/api/auth/callback?error=access_denied`, {
      redirect: 'manual',
    })

    await t.test('OAuth callback returns a bearer token in the frontend fragment, not a session cookie', async () => {
      const pool = {
        async query(sql) {
          if (sql.includes('WHERE github_id = $1')) return { rows: [], rowCount: 0 }
          if (sql.includes('WHERE lower(github_login)')) return { rows: [], rowCount: 0 }
          if (sql.includes('FROM team_member tm')) {
            return { rows: [{ id: '7', name: 'Existing team' }], rowCount: 1 }
          }
          if (sql.includes('INSERT INTO app_user')) {
            return { rows: [{ id: '11', role: 'student' }], rowCount: 1 }
          }
          throw new Error(`Unexpected query: ${sql}`)
        },
      }
      const app = express()
      app.use('/api', createAuthRouter({
        pool,
        env: {
          SESSION_SECRET: secret,
          OAUTH_CLIENT_ID: 'test-client-id',
          OAUTH_CLIENT_SECRET: 'test-client-secret',
          API_ORIGIN: 'https://sprintproof-api.onrender.com',
          CLIENT_ORIGIN: 'https://sherpa-debug.github.io',
        },
        fetchImpl: async (url) => {
          if (url === 'https://github.com/login/oauth/access_token') {
            return { ok: true, json: async () => ({ access_token: 'github-access-token' }) }
          }
          if (url === 'https://api.github.com/user') {
            return { ok: true, json: async () => ({ id: 42, login: 'octocat', name: 'Octocat' }) }
          }
          throw new Error(`Unexpected URL: ${url}`)
        },
      }))
      const oauthServer = app.listen(0)
      await new Promise((resolve) => oauthServer.once('listening', resolve))
      const oauthBaseUrl = `http://127.0.0.1:${oauthServer.address().port}`

      try {
        const login = await fetch(`${oauthBaseUrl}/api/auth/github?returnTo=%2FSOEN6841%2F`, {
          redirect: 'manual',
        })
        const state = new URL(login.headers.get('location')).searchParams.get('state')
        const oauthCookie = login.headers.get('set-cookie').split(';', 1)[0]
        const callback = await fetch(
          `${oauthBaseUrl}/api/auth/callback?code=github-code&state=${encodeURIComponent(state)}`,
          { headers: { Cookie: oauthCookie }, redirect: 'manual' },
        )
        const redirectUrl = new URL(callback.headers.get('location'))
        const accessToken = new URLSearchParams(redirectUrl.hash.slice(1)).get('token')

        assert.equal(callback.status, 302)
        assert.equal(redirectUrl.origin, 'https://sherpa-debug.github.io')
        assert.equal(redirectUrl.pathname, '/SOEN6841/')
        assert.ok(accessToken)
        assert.doesNotMatch(callback.headers.get('set-cookie'), /sprintproof_session=/)

        const sessionResponse = await fetch(`${oauthBaseUrl}/api/auth/session`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        })
        const sessionResult = await sessionResponse.json()
        assert.deepEqual(sessionResult.session, {
          githubId: '42',
          login: 'octocat',
          name: 'Octocat',
          avatarUrl: null,
          role: 'student',
          team: { id: '7', name: 'Existing team' },
        })
        assert.ok(sessionResult.accessToken)
      } finally {
        await new Promise((resolve, reject) => {
          oauthServer.close((error) => (error ? reject(error) : resolve()))
        })
      }
    })
    assert.equal(
      failedCallback.headers.get('location'),
      'https://sherpa-debug.github.io/SOEN6841-Agile-Team-Collaboration-and-Sprint-Management-Platform/?authError=github',
    )
  } finally {
    await new Promise((resolve, reject) => {
      configuredServer.close((error) => (error ? reject(error) : resolve()))
    })
  }
})

test('students can join a team using its legacy team invite_code', async () => {
  const queries = []
  const client = {
    async query(sql, params = []) {
      queries.push({ sql, params })
      if (sql === 'SELECT id FROM app_user WHERE github_id = $1 FOR UPDATE') {
        return { rows: [{ id: '11' }], rowCount: 1 }
      }
      if (sql === 'SELECT 1 FROM team_member WHERE user_id = $1 LIMIT 1') {
        return { rows: [], rowCount: 0 }
      }
      if (sql.includes('FROM team_invite i')) return { rows: [], rowCount: 0 }
      if (sql.includes('upper(t.invite_code) = $1')) {
        assert.deepEqual(params, ['356FFF0E43', '11'])
        return { rows: [{ team_id: '7', team_name: 'Sprint team', user_id: '11' }], rowCount: 1 }
      }
      if (sql.startsWith('INSERT INTO team_member')) return { rows: [], rowCount: 1 }
      return { rows: [], rowCount: 0 }
    },
    release() {},
  }
  const app = express()
  app.use(express.json())
  app.use('/api', createAuthRouter({
    pool: { connect: async () => client },
    env: { SESSION_SECRET: secret },
  }))
  const joinServer = app.listen(0)
  await new Promise((resolve) => joinServer.once('listening', resolve))
  const token = createAccessToken({
    uid: '11',
    githubId: '42',
    login: 'octocat',
    role: 'student',
    team: null,
  }, secret)

  try {
    const joinUrl = `http://127.0.0.1:${joinServer.address().port}/api/teams/join`
    const response = await fetch(joinUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Origin: new URL(joinUrl).origin,
      },
      body: JSON.stringify({ code: '356fff0e43' }),
    })

    assert.equal(response.status, 200)
    const result = await response.json()
    assert.deepEqual(result.session.team, { id: '7', name: 'Sprint team' })
    assert.ok(result.accessToken)
    assert.ok(queries.some(({ sql }) => sql.includes('upper(t.invite_code) = $1')))
  } finally {
    await new Promise((resolve, reject) => {
      joinServer.close((error) => (error ? reject(error) : resolve()))
    })
  }
})

test('invalid OAuth state and unauthenticated team requests are rejected', async () => {
  const callback = await fetch(`${baseUrl}/api/auth/callback?code=not-used&state=wrong`, {
    redirect: 'manual',
  })
  assert.equal(callback.status, 302)
  assert.equal(callback.headers.get('location'), `${baseUrl}/?authError=github`)

  const createTeam = await fetch(`${baseUrl}/api/teams`, {
    method: 'POST',
    headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Team' }),
  })
  assert.equal(createTeam.status, 401)
  assert.deepEqual(await createTeam.json(), { error: 'Sign in with GitHub to create a team.' })
})
