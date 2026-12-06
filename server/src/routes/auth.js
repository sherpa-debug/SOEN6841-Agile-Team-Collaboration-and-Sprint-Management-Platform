import { randomBytes } from 'node:crypto'
import { Router } from 'express'
import {
  clearCookie,
  createAccessToken,
  createInviteCode,
  createOAuthStateCookie,
  getCookie,
  hashInviteCode,
  normalizeInviteCode,
  oauthCookieName,
  readOAuthStateCookie,
  readAccessToken,
  readSessionCookie,
  sessionCookieName,
} from '../auth/session.js'
import { getDatabasePool } from '../database.js'

function isSecure(request, env) {
  return request.secure || env.NODE_ENV === 'production'
}

function requestOrigin(request) {
  return `${request.protocol}://${request.get('host')}`
}

function clientOrigin(request, env) {
  return new URL(env.CLIENT_ORIGIN || requestOrigin(request)).origin
}

function clientUrl(path, request, env) {
  return `${clientOrigin(request, env)}${safeReturnTo(path)}`
}

function apiOrigin(request, env) {
  return new URL(env.API_ORIGIN || requestOrigin(request)).origin
}

function clientBasePath(env) {
  const segments = (env.CLIENT_BASE_PATH || '/').split('/').filter(Boolean)
  return segments.length ? `/${segments.join('/')}/` : '/'
}

function safeReturnTo(value) {
  return typeof value === 'string'
    && value.startsWith('/')
    && !value.startsWith('//')
    && !value.includes('\\')
    && !/[\r\n]/.test(value)
    ? value
    : '/'
}

function getSession(request, secret) {
  const accessTokenSession = readAccessToken(request, secret)
  if (accessTokenSession) return accessTokenSession
  const token = getCookie(request, sessionCookieName())
  return token ? readSessionCookie(token, secret) : null
}

function sendError(response, status, message) {
  return response.status(status).json({ error: message })
}

function isRepo(value) {
  if (typeof value !== 'string') return false
  const [owner, name, ...extra] = value.split('/')
  return extra.length === 0
    && /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(owner || '')
    && /^[A-Za-z0-9._-]{1,100}$/.test(name || '')
    && name !== '.'
    && name !== '..'
}

async function saveGitHubUser(pool, profile) {
  const found = await pool.query(
    `SELECT id FROM app_user WHERE github_id = $1 LIMIT 1`,
    [String(profile.id)],
  )
  const existing = found.rowCount ? found : await pool.query(
    `SELECT id FROM app_user WHERE lower(github_login) = lower($1) AND github_id IS NULL LIMIT 1`,
    [profile.login],
  )

  if (existing.rowCount) {
    const updated = await pool.query(
      `UPDATE app_user
       SET github_id = $1, github_login = $2, name = $3, avatar_url = $4
       WHERE id = $5
       RETURNING id, role`,
      [String(profile.id), profile.login, profile.name || profile.login, profile.avatar_url || null, existing.rows[0].id],
    )
    return updated.rows[0]
  }

  const inserted = await pool.query(
    `INSERT INTO app_user (github_id, github_login, name, avatar_url)
     VALUES ($1, $2, $3, $4)
     RETURNING id, role`,
    [String(profile.id), profile.login, profile.name || profile.login, profile.avatar_url || null],
  )
  return inserted.rows[0]
}

export function createAuthRouter({
  pool,
  env = process.env,
  fetchImpl = fetch,
} = {}) {
  const router = Router()
  const database = () => pool || getDatabasePool()

  router.use((request, response, next) => {
    if (request.method !== 'POST') return next()
    const origin = request.get('origin')
    const expectedOrigin = clientOrigin(request, env)
    if (origin !== expectedOrigin) return sendError(response, 403, 'Request origin is not allowed.')
    return next()
  })

  router.get('/auth/github', (request, response) => {
    const clientId = env.OAUTH_CLIENT_ID
    const sessionSecret = env.SESSION_SECRET
    if (!clientId || !sessionSecret || sessionSecret.length < 32) {
      return sendError(response, 503, 'GitHub sign-in is not configured on the server.')
    }

    const origin = apiOrigin(request, env)
    const { state, cookie } = createOAuthStateCookie(
      safeReturnTo(request.query.returnTo),
      sessionSecret,
      isSecure(request, env),
    )
    const authorize = new URL('https://github.com/login/oauth/authorize')
    authorize.searchParams.set('client_id', clientId)
    authorize.searchParams.set('redirect_uri', `${origin}/api/auth/callback`)
    authorize.searchParams.set('scope', 'read:user')
    authorize.searchParams.set('state', state)
    response.setHeader('Set-Cookie', cookie)
    return response.redirect(authorize.toString())
  })

  router.get('/auth/callback', async (request, response) => {
    const sessionSecret = env.SESSION_SECRET
    const clearOAuthCookie = clearCookie(oauthCookieName(), isSecure(request, env))
    const errorPath = `${clientBasePath(env)}?authError=github`
    const redirectError = () => response.redirect(clientUrl(errorPath, request, env))
    if (!sessionSecret || sessionSecret.length < 32 || request.query.error) {
      response.setHeader('Set-Cookie', clearOAuthCookie)
      return redirectError()
    }

    const oauth = readOAuthStateCookie(getCookie(request, oauthCookieName()), sessionSecret)
    if (!oauth || oauth.state !== request.query.state) {
      response.setHeader('Set-Cookie', clearOAuthCookie)
      return redirectError()
    }

    const clientId = env.OAUTH_CLIENT_ID
    const clientSecret = env.OAUTH_CLIENT_SECRET
    const code = request.query.code
    if (!clientId || !clientSecret || typeof code !== 'string') {
      response.setHeader('Set-Cookie', clearOAuthCookie)
      return redirectError()
    }

    try {
      const callbackUrl = `${apiOrigin(request, env)}/api/auth/callback`
      const tokenResponse = await fetchImpl('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: callbackUrl,
        }),
      })
      if (!tokenResponse.ok) throw new Error('GitHub token exchange failed.')
      const tokenData = await tokenResponse.json()
      if (!tokenData.access_token) throw new Error('GitHub did not return an access token.')

      const profileResponse = await fetchImpl('https://api.github.com/user', {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${tokenData.access_token}`,
          'X-GitHub-Api-Version': '2022-11-28',
        },
      })
      if (!profileResponse.ok) throw new Error('GitHub profile lookup failed.')
      const profile = await profileResponse.json()
      if (!profile.id || !profile.login) throw new Error('GitHub returned an incomplete profile.')

      const user = await saveGitHubUser(database(), profile)
      const session = {
        uid: String(user.id),
        githubId: String(profile.id),
        login: profile.login,
        name: profile.name || profile.login,
        avatarUrl: profile.avatar_url || null,
        role: user.role,
        team: user.role === 'student' ? null : { id: '*', name: 'All teams' },
      }
      response.setHeader('Set-Cookie', [
        clearOAuthCookie,
      ])
      const accessToken = createAccessToken(session, sessionSecret)
      const redirectUrl = new URL(clientUrl(oauth.returnTo, request, env))
      redirectUrl.hash = `token=${encodeURIComponent(accessToken)}`
      return response.redirect(redirectUrl.toString())
    } catch (error) {
      console.error('GitHub OAuth callback failed:', error)
      response.setHeader('Set-Cookie', clearOAuthCookie)
      return redirectError()
    }
  })

  router.get('/auth/session', async (request, response, next) => {
    let session = env.SESSION_SECRET ? getSession(request, env.SESSION_SECRET) : null
    try {
      if (session?.uid && session.role === 'student') {
        const membership = await database().query(
          `SELECT t.id, t.name
           FROM team_member tm
           JOIN team t ON t.id = tm.team_id
           WHERE tm.user_id = $1
           ORDER BY tm.team_id
           LIMIT 1`,
          [session.uid],
        )
        session = {
          ...session,
          team: membership.rows[0]
            ? { id: String(membership.rows[0].id), name: membership.rows[0].name }
            : null,
        }
      }
      const { uid: _uid, ...publicSession } = session || {}
      response.set('Cache-Control', 'no-store')
      return response.json({
        session: session ? publicSession : null,
        ...(session?.uid ? { accessToken: createAccessToken(session, env.SESSION_SECRET) } : {}),
      })
    } catch (error) {
      return next(error)
    }
  })

  router.post('/auth/logout', (request, response) => {
    return response.status(200)
      .setHeader('Set-Cookie', clearCookie(sessionCookieName(), isSecure(request, env)))
      .json({ ok: true })
  })

  router.post('/teams', async (request, response, next) => {
    const session = env.SESSION_SECRET ? getSession(request, env.SESSION_SECRET) : null
    if (!session) return sendError(response, 401, 'Sign in with GitHub to create a team.')
    if (session.role !== 'student') return sendError(response, 403, 'Staff accounts cannot create teams.')
    if (session.team) return sendError(response, 409, 'You already belong to a team.')
    const name = typeof request.body?.name === 'string' ? request.body.name.trim() : ''
    if (name.length < 2 || name.length > 60) {
      return sendError(response, 400, 'Team name must be between 2 and 60 characters.')
    }
    const repoInput = request.body?.repo
    const repo = typeof repoInput === 'string' && repoInput.trim() ? repoInput.trim() : null
    if (repoInput != null && typeof repoInput !== 'string') {
      return sendError(response, 400, 'Repository must be written as owner/name.')
    }
    if (repo !== null && !isRepo(repo)) {
      return sendError(response, 400, 'Repository must be written as owner/name.')
    }

    const client = await database().connect().catch(next)
    if (!client) return undefined
    try {
      await client.query('BEGIN')
      const membership = await client.query(
        'SELECT id FROM app_user WHERE github_id = $1 FOR UPDATE',
        [session.githubId],
      )
      if (!membership.rowCount) throw new Error('Signed-in user is missing from the database.')
      const existingMembership = await client.query(
        'SELECT 1 FROM team_member WHERE user_id = $1 LIMIT 1',
        [membership.rows[0].id],
      )
      if (existingMembership.rowCount) {
        await client.query('ROLLBACK')
        return sendError(response, 409, 'You already belong to a team.')
      }

      let course = await client.query('SELECT id FROM course ORDER BY id LIMIT 1')
      if (!course.rowCount) {
        course = await client.query(
          "INSERT INTO course (name, term) VALUES ('SprintProof', 'Current') RETURNING id",
        )
      }
      const team = await client.query(
        'INSERT INTO team (course_id, name, repo, invite_code) VALUES ($1, $2, $3, $4) RETURNING id, name, repo',
        [course.rows[0].id, name, repo || null, randomBytes(24).toString('hex')],
      )
      await client.query(
        'INSERT INTO team_member (team_id, user_id) VALUES ($1, $2)',
        [team.rows[0].id, membership.rows[0].id],
      )
      await client.query('COMMIT')

      const nextSession = {
        ...session,
        team: { id: String(team.rows[0].id), name: team.rows[0].name },
      }
      const { uid: _uid, ...publicSession } = nextSession
      return response.status(201).json({
        session: publicSession,
        accessToken: createAccessToken(nextSession, env.SESSION_SECRET),
      })
    } catch (error) {
      await client.query('ROLLBACK')
      return next(error)
    } finally {
      client.release()
    }
  })

  router.post('/teams/invites', async (request, response, next) => {
    const session = env.SESSION_SECRET ? getSession(request, env.SESSION_SECRET) : null
    if (!session?.team) return sendError(response, 401, 'Sign in and join a team before inviting members.')
    if (session.role !== 'student') return sendError(response, 403, 'Staff accounts cannot invite members.')

    try {
      const membership = await database().query(
        `SELECT tm.user_id
         FROM team_member tm
         JOIN app_user u ON u.id = tm.user_id
         WHERE tm.team_id = $1 AND u.github_id = $2`,
        [session.team.id, session.githubId],
      )
      if (!membership.rowCount) return sendError(response, 403, 'You are not a member of this team.')

      const code = createInviteCode()
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      await database().query(
        'INSERT INTO team_invite (code_hash, team_id, created_by, expires_at) VALUES ($1, $2, $3, $4)',
        [hashInviteCode(code), session.team.id, membership.rows[0].user_id, expiresAt],
      )
      return response.status(201).json({ code, expiresAt: expiresAt.toISOString() })
    } catch (error) {
      return next(error)
    }
  })

  router.post('/teams/join', async (request, response, next) => {
    const session = env.SESSION_SECRET ? getSession(request, env.SESSION_SECRET) : null
    if (!session) return sendError(response, 401, 'Sign in with GitHub to join a team.')
    if (session.role !== 'student') return sendError(response, 403, 'Staff accounts cannot join student teams.')
    if (session.team) return sendError(response, 409, 'You already belong to a team.')
    const code = normalizeInviteCode(request.body?.code)
    if (code.length < 10 || code.length > 64) return sendError(response, 400, 'Enter a valid team invitation.')

    const client = await database().connect().catch(next)
    if (!client) return undefined
    try {
      await client.query('BEGIN')
      const user = await client.query(
        'SELECT id FROM app_user WHERE github_id = $1 FOR UPDATE',
        [session.githubId],
      )
      if (!user.rowCount) {
        await client.query('ROLLBACK')
        return sendError(response, 401, 'Your GitHub account is no longer available.')
      }
      const existingMembership = await client.query(
        'SELECT 1 FROM team_member WHERE user_id = $1 LIMIT 1',
        [user.rows[0].id],
      )
      if (existingMembership.rowCount) {
        await client.query('ROLLBACK')
        return sendError(response, 409, 'You already belong to a team.')
      }

      let invite = await client.query(
        `SELECT i.team_id, t.name AS team_name, u.id AS user_id
         FROM team_invite i
         JOIN team t ON t.id = i.team_id
         JOIN app_user u ON u.id = $2
         WHERE i.code_hash = $1 AND i.expires_at > now()
         FOR UPDATE OF i`,
        [hashInviteCode(code), user.rows[0].id],
      )
      if (!invite.rowCount) {
        invite = await client.query(
          `SELECT t.id AS team_id, t.name AS team_name, u.id AS user_id
           FROM team t
           JOIN app_user u ON u.id = $2
           WHERE upper(t.invite_code) = $1`,
          [code, user.rows[0].id],
        )
      }
      if (!invite.rowCount) {
        await client.query('ROLLBACK')
        return sendError(response, 404, 'This invitation is invalid or has expired.')
      }
      await client.query(
        'INSERT INTO team_member (team_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [invite.rows[0].team_id, invite.rows[0].user_id],
      )
      await client.query('COMMIT')
      const nextSession = {
        ...session,
        team: { id: String(invite.rows[0].team_id), name: invite.rows[0].team_name },
      }
      const { uid: _uid, ...publicSession } = nextSession
      return response.json({
        session: publicSession,
        accessToken: createAccessToken(nextSession, env.SESSION_SECRET),
      })
    } catch (error) {
      await client.query('ROLLBACK')
      return next(error)
    } finally {
      client.release()
    }
  })

  return router
}

export default createAuthRouter
