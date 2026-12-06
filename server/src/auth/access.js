// Server-side access rules (NFR3, FR7, tests T7 and T12). The same rules as
// client/src/lib/access.js, enforced where they count: on every API request.
//   - no signed-in user              -> 401
//   - a student                      -> only their own team, read and write
//   - a TA or instructor             -> every team, read only (403 on create, update, delete)
//   - an unknown role or action      -> 403
//
// The difference from the browser copy: a student's team comes from the database (team_member),
// never from the signed session snapshot, which can be out of date.
//
// How a route uses this (see routes/teams.js and routes/team-data.js):
//   router.use(requireSession(env))                      // 401 without a valid bearer token
//   router.get('/teams', requireStaff, handler)          // 403 for students
//   const access = await checkTeamAccess(db, request.session, { action: 'update' })
//   if (!access.ok) return response.status(access.status).json({ error: access.error })
//   // access.team is the team to work on; access.userId is the student's app_user.id (null for staff)
import { getCookie, readAccessToken, readSessionCookie, sessionCookieName } from './session.js'

export const ROLES = Object.freeze(['student', 'ta', 'instructor'])
export const STAFF_ROLES = Object.freeze(['ta', 'instructor'])
export const ACTIONS = Object.freeze(['read', 'create', 'update', 'delete'])

// A session without a role is a student. An unknown role is kept as it is, so it gets no access.
export const roleOf = (session) => session?.role ?? 'student'
export const isStaff = (session) => STAFF_ROLES.includes(roleOf(session))
export const isStudent = (session) => roleOf(session) === 'student'

const allow = () => ({ ok: true })
const deny = (status, error) => ({ ok: false, status, error })
const sameId = (left, right) => left != null && right != null && String(left) === String(right)

// Decide one request. Pure: a session, an action, the team asked for and (for a student) the team
// the database says they belong to. Returns { ok: true } or { ok: false, status, error }.
// ownTeamId defaults to the session's team, so the rule matches the browser copy when no
// database lookup is needed.
export function authorize(session, { action, teamId, ownTeamId = session?.team?.id } = {}) {
  if (!session?.githubId) return deny(401, 'Sign in with GitHub first.')
  if (!ACTIONS.includes(action)) return deny(403, 'Unknown action.')

  const role = roleOf(session)
  if (!ROLES.includes(role)) return deny(403, 'Unknown role.')

  if (role === 'student') {
    if (ownTeamId == null || ownTeamId === '*') return deny(403, 'Join a team before accessing team data.')
    if (!sameId(ownTeamId, teamId)) return deny(403, 'Students can only reach their own team.')
    return allow()
  }

  // ta or instructor
  if (action !== 'read') return deny(403, 'TAs and instructors have read-only access.')
  return allow()
}

export const canRead = (session, teamId, ownTeamId) =>
  authorize(session, { action: 'read', teamId, ownTeamId }).ok

// True when the session may create, update and delete in this team (the three actions go together)
export const canWrite = (session, teamId, ownTeamId) =>
  ['create', 'update', 'delete'].every((action) => authorize(session, { action, teamId, ownTeamId }).ok)

// ---- Sessions ----

// The signed-in session from a bearer token (or legacy cookie), or null when invalid or expired
export function readSession(request, secret) {
  const accessTokenSession = readAccessToken(request, secret)
  if (accessTokenSession) return accessTokenSession
  const token = getCookie(request, sessionCookieName())
  return token && secret ? readSessionCookie(token, secret) : null
}

const sendError = (response, status, error) => response.status(status).json({ error })

// Middleware: 401 unless the request carries a valid session; otherwise sets request.session
export function requireSession(env = process.env, message = 'Sign in with GitHub to access team data.') {
  return (request, response, next) => {
    const session = readSession(request, env.SESSION_SECRET)
    if (!session) return sendError(response, 401, message)
    request.session = session
    return next()
  }
}

// Middleware: 403 unless request.session has one of the roles (run after requireSession)
export function requireRole(roles, message = 'You do not have access to this page.') {
  const allowed = new Set(roles)
  return (request, response, next) => {
    if (!request.session?.githubId) return sendError(response, 401, 'Sign in with GitHub first.')
    if (!allowed.has(roleOf(request.session))) return sendError(response, 403, message)
    return next()
  }
}

export const requireStaff = requireRole(STAFF_ROLES, 'Only teaching staff can view all teams.')

// ---- Team lookups (database) ----

// The student's own team, with their app_user id, or null when they have not joined one
export async function findOwnTeam(db, session) {
  const result = await db.query(
    `SELECT t.id, t.course_id, t.name, t.repo, u.id AS user_id
     FROM app_user u
     JOIN team_member tm ON tm.user_id = u.id
     JOIN team t ON t.id = tm.team_id
     WHERE u.github_id = $1
     ORDER BY t.id
     LIMIT 1`,
    [String(session.githubId)],
  )
  return result.rows[0] ?? null
}

async function findTeam(db, teamId) {
  const result = await db.query('SELECT id, course_id, name, repo FROM team WHERE id = $1', [String(teamId)])
  return result.rows[0] ?? null
}

const TEAM_ID = /^[1-9]\d{0,18}$/

// One call for a route that works on a team. Decides the team and whether the action is allowed:
//   - a student always works on their own team; asking for another team (teamId) is a 403
//   - staff must name a team (teamId) and may only read it
// Returns { ok: true, team, userId } or { ok: false, status, error }.
export async function checkTeamAccess(db, session, { action, teamId = null } = {}) {
  if (!session?.githubId) return deny(401, 'Sign in with GitHub first.')
  const role = roleOf(session)
  if (!ROLES.includes(role)) return deny(403, 'Unknown role.')
  if (!ACTIONS.includes(action)) return deny(403, 'Unknown action.')
  const asked = teamId == null || teamId === '' ? null : String(teamId)

  if (role === 'student') {
    const own = await findOwnTeam(db, session)
    const decision = authorize(session, { action, teamId: asked ?? own?.id, ownTeamId: own?.id ?? null })
    if (!decision.ok) {
      return own || decision.status !== 403
        ? decision
        : deny(403, action === 'read' ? 'Join a team before accessing team data.' : 'Join a team before changing team data.')
    }
    const { user_id: userId, ...team } = own
    return { ok: true, team, userId }
  }

  // ta or instructor: read-only, on a team they name
  const decision = authorize(session, { action, teamId: asked })
  if (!decision.ok) return decision
  if (!asked || !TEAM_ID.test(asked)) return deny(400, 'Choose a team to view.')
  const team = await findTeam(db, asked)
  return team ? { ok: true, team, userId: null } : deny(404, 'Team not found.')
}

// ---- Private database fields never reach the browser (NFR3, T12) ----

const SECRET_KEY = /token|secret|password|authorization|credential|invite_code|code_hash/i

// A copy of the value without any field whose name looks like a secret, at any depth
export function stripSecrets(value) {
  if (Array.isArray(value)) return value.map(stripSecrets)
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !SECRET_KEY.test(key))
        .map(([key, inner]) => [key, stripSecrets(inner)]),
    )
  }
  return value
}

// True when the value has a field that looks like a secret, at any depth
export function hasSecrets(value) {
  if (Array.isArray(value)) return value.some(hasSecrets)
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.entries(value).some(([key, inner]) => SECRET_KEY.test(key) || hasSecrets(inner))
  }
  return false
}
