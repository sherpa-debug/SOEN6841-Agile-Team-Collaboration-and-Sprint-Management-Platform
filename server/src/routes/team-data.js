import { Router } from 'express'
import {
  getCookie,
  readSessionCookie,
  sessionCookieName,
} from '../auth/session.js'
import { getDatabasePool } from '../database.js'

const TASK_TYPES = new Set(['Requirements', 'Design', 'Implementation', 'Testing', 'Documentation'])
const TASK_STATUSES = new Set(['todo', 'in_progress', 'done'])
const ID = /^\d+$/
const MAX_BIGINT = 9_223_372_036_854_775_807n

const sendError = (response, status, message) => response.status(status).json({ error: message })
const validId = (value) => (typeof value === 'number' && Number.isSafeInteger(value) && value > 0)
  || (typeof value === 'string' && ID.test(value) && BigInt(value) > 0n && BigInt(value) <= MAX_BIGINT)
const idValue = (value) => (typeof value === 'number' ? String(value) : value)

function isRepo(value) {
  if (typeof value !== 'string') return false
  const [owner, name, ...extra] = value.split('/')
  return extra.length === 0
    && /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(owner || '')
    && /^[A-Za-z0-9._-]{1,100}$/.test(name || '')
    && name !== '.'
    && name !== '..'
}

function isDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T12:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function sessionFrom(request, secret) {
  const token = getCookie(request, sessionCookieName())
  return token && secret ? readSessionCookie(token, secret) : null
}

async function transaction(pool, action) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await action(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

async function getStudentTeam(pool, session) {
  const result = await pool.query(
    `SELECT t.id, t.course_id, t.name, t.repo, u.id AS user_id
     FROM app_user u
     JOIN team_member tm ON tm.user_id = u.id
     JOIN team t ON t.id = tm.team_id
     WHERE u.github_id = $1
     ORDER BY t.id
     LIMIT 2`,
    [session.githubId],
  )
  return result.rows[0] ?? null
}

async function getTeamForRequest(pool, request, session) {
  if (session.role === 'student') {
    const team = await getStudentTeam(pool, session)
    if (!team) return { error: [403, 'Join a team before accessing team data.'] }
    if (request.query.team != null && String(team.id) !== String(request.query.team)) {
      return { error: [403, 'You can only access your own team.'] }
    }
    return { team, userId: team.user_id }
  }
  if (!validId(request.query.team)) return { error: [400, 'Choose a team to view.'] }
  const result = await pool.query(
    'SELECT id, course_id, name, repo FROM team WHERE id = $1',
    [idValue(request.query.team)],
  )
  return result.rowCount
    ? { team: result.rows[0], userId: null }
    : { error: [404, 'Team not found.'] }
}

async function requireStudentTeam(pool, request, response, session) {
  if (session.role !== 'student') {
    sendError(response, 403, 'Staff accounts have read-only access.')
    return null
  }
  const team = await getStudentTeam(pool, session)
  if (!team) {
    sendError(response, 403, 'Join a team before changing team data.')
    return null
  }
  return team
}

const taskSelect = `
  SELECT t.key, t.title, t.sprint_id AS "sprintId", t.assignee_id AS "assigneeId",
         t.type, t.points, t.status,
         COALESCE(array_agg(tc.criterion_id ORDER BY tc.criterion_id)
           FILTER (WHERE tc.criterion_id IS NOT NULL), '{}') AS criteria
  FROM task t
  LEFT JOIN task_criterion tc ON tc.task_id = t.id
`

async function readTask(pool, teamId, key) {
  const result = await pool.query(
    `${taskSelect} WHERE t.team_id = $1 AND t.key = $2 GROUP BY t.id`,
    [teamId, key],
  )
  return result.rows[0] ?? null
}

function normalizeTaskInput(body, partial = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Provide task details.' }
  const allowed = new Set(['title', 'type', 'points', 'assigneeId', 'sprintId', 'status', 'criteria'])
  if (Object.keys(body).some((key) => !allowed.has(key))) return { error: 'Task contains an unsupported field.' }
  if (!partial || Object.hasOwn(body, 'title')) {
    if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 120) {
      return { error: 'Task title must be between 1 and 120 characters.' }
    }
  }
  if ((!partial || Object.hasOwn(body, 'type')) && !TASK_TYPES.has(body.type)) {
    return { error: 'Choose a valid task type.' }
  }
  if ((!partial || Object.hasOwn(body, 'points'))
    && (!Number.isInteger(body.points) || body.points < 0 || body.points > 100)) {
    return { error: 'Story points must be a whole number from 0 to 100.' }
  }
  if (Object.hasOwn(body, 'assigneeId') && body.assigneeId !== null && !validId(body.assigneeId)) {
    return { error: 'Choose a valid team member.' }
  }
  if (Object.hasOwn(body, 'sprintId') && body.sprintId !== null && !validId(body.sprintId)) {
    return { error: 'Choose a valid sprint or Backlog.' }
  }
  if ((!partial || Object.hasOwn(body, 'status')) && !TASK_STATUSES.has(body.status ?? 'todo')) {
    return { error: 'Choose a valid task status.' }
  }
  if (Object.hasOwn(body, 'criteria')
    && (!Array.isArray(body.criteria) || body.criteria.some((value) => !validId(value)))) {
    return { error: 'Choose valid rubric criteria.' }
  }
  return {
    value: {
      ...body,
      ...(Object.hasOwn(body, 'title') ? { title: body.title.trim() } : {}),
      ...(Object.hasOwn(body, 'assigneeId') ? { assigneeId: body.assigneeId == null ? null : idValue(body.assigneeId) } : {}),
      ...(Object.hasOwn(body, 'sprintId') ? { sprintId: body.sprintId == null ? null : idValue(body.sprintId) } : {}),
      ...(Object.hasOwn(body, 'criteria') ? { criteria: [...new Set(body.criteria.map(idValue))] } : {}),
      ...(!partial && body.status == null ? { status: 'todo' } : {}),
      ...(!partial && body.sprintId == null ? { sprintId: null } : {}),
      ...(!partial && body.assigneeId == null ? { assigneeId: null } : {}),
      ...(!partial && body.criteria == null ? { criteria: [] } : {}),
    },
  }
}

async function validateTaskReferences(db, team, fields) {
  if (fields.assigneeId != null) {
    const member = await db.query(
      'SELECT 1 FROM team_member WHERE team_id = $1 AND user_id = $2',
      [team.id, fields.assigneeId],
    )
    if (!member.rowCount) return 'Assignee must be a member of this team.'
  }
  if (fields.sprintId != null) {
    const sprint = await db.query(
      'SELECT 1 FROM sprint WHERE id = $1 AND team_id = $2',
      [fields.sprintId, team.id],
    )
    if (!sprint.rowCount) return 'Sprint does not belong to this team.'
  }
  if (fields.criteria?.length) {
    const criteria = await db.query(
      'SELECT id FROM rubric_criterion WHERE course_id = $1 AND id = ANY($2::bigint[])',
      [team.course_id, fields.criteria],
    )
    if (criteria.rowCount !== fields.criteria.length) return 'One or more rubric criteria are not available.'
  }
  return null
}

async function setTaskCriteria(db, taskId, criteria) {
  await db.query('DELETE FROM task_criterion WHERE task_id = $1', [taskId])
  for (const criterionId of criteria) {
    await db.query(
      'INSERT INTO task_criterion (task_id, criterion_id) VALUES ($1, $2)',
      [taskId, criterionId],
    )
  }
}

async function loadTeamCheckins(pool, teamId) {
  const result = await pool.query(
    `SELECT pc.id, pc.sprint_id AS "sprintId", pc.rater_id AS "raterId",
            pc.ratee_id AS "rateeId", pc.rating, pc.comment, pc.status,
            pc.updated_at AS "updatedAt"
     FROM peer_checkin pc
     JOIN sprint s ON s.id = pc.sprint_id
     WHERE s.team_id = $1
     ORDER BY pc.sprint_id, pc.rater_id, pc.ratee_id`,
    [teamId],
  )
  return result.rows
}

export function createTeamDataRouter({ pool, env = process.env } = {}) {
  const router = Router()
  const database = () => pool || getDatabasePool()

  router.use((request, response, next) => {
    const path = request.path
    const method = request.method
    const protectedRoute = (method === 'GET' && ['/team-data', '/teams'].includes(path))
      || (method === 'PATCH' && (path === '/teams/current' || /^\/tasks\/[^/]+$/.test(path)))
      || (method === 'POST' && ['/sprints', '/tasks', '/ai-log'].includes(path))
      || (method === 'PUT' && ['/criteria', '/checkins'].includes(path))
      || (method === 'DELETE' && /^\/ai-log\/[^/]+$/.test(path))
    if (!protectedRoute) return next()
    const session = sessionFrom(request, env.SESSION_SECRET)
    if (!session) return sendError(response, 401, 'Sign in with GitHub to access team data.')
    request.session = session
    return next()
  })

  router.get('/team-data', async (request, response, next) => {
    try {
      const db = database()
      const access = await getTeamForRequest(db, request, request.session)
      if (access.error) return sendError(response, ...access.error)
      const { team, userId } = access
      const [members, sprints, criteria, tasks, aiLog, checkins, commits, pullRequests, syncResult] = await Promise.all([
        db.query(
          `SELECT u.id, u.name, u.github_login AS login, u.avatar_url AS "avatarUrl"
           FROM team_member tm JOIN app_user u ON u.id = tm.user_id
           WHERE tm.team_id = $1 ORDER BY u.id`,
          [team.id],
        ),
        db.query(
          `SELECT id, number, start_date AS start, end_date AS "end"
           FROM sprint WHERE team_id = $1 ORDER BY number`,
          [team.id],
        ),
        db.query(
          'SELECT id, name FROM rubric_criterion WHERE course_id = $1 ORDER BY id',
          [team.course_id],
        ),
        db.query(`${taskSelect} WHERE t.team_id = $1 GROUP BY t.id ORDER BY t.id`, [team.id]),
        db.query(
          `SELECT a.id, t.key AS "taskKey", a.user_id AS "userId", a.tool, a.purpose,
                  a.verified, a.verification_check AS "check", a.created_at AS "createdAt"
           FROM ai_usage a JOIN task t ON t.id = a.task_id
           WHERE t.team_id = $1 ORDER BY a.created_at, a.id`,
          [team.id],
        ),
        loadTeamCheckins(db, team.id),
        db.query(
          `SELECT c.sha, c.author_id AS "authorId", c.message, t.key AS "taskKey",
                  c.committed_at AS date
           FROM commits c LEFT JOIN task t ON t.id = c.task_id
           WHERE c.team_id = $1 ORDER BY c.committed_at, c.sha`,
          [team.id],
        ),
        db.query(
          `SELECT p.number, p.author_id AS "authorId", p.title, p.branch,
                  t.key AS "taskKey", p.merged_at AS date
           FROM pull_request p LEFT JOIN task t ON t.id = p.task_id
           WHERE p.team_id = $1 ORDER BY p.number`,
          [team.id],
        ),
        db.query(
          'SELECT last_sync_at AS "lastSyncAt", status, last_error AS "lastError" FROM sync_state WHERE team_id = $1',
          [team.id],
        ),
      ])
      return response.json({
        team: { id: team.id, name: team.name, repo: team.repo },
        currentUserId: userId,
        members: members.rows,
        tasks: tasks.rows,
        sprints: sprints.rows,
        criteria: criteria.rows,
        aiLog: aiLog.rows,
        checkins,
        commits: commits.rows,
        pullRequests: pullRequests.rows,
        sync: syncResult.rows[0] ?? { lastSyncAt: null, status: 'never', lastError: null },
      })
    } catch (error) {
      return next(error)
    }
  })

  router.get('/teams', async (request, response, next) => {
    if (!['ta', 'instructor'].includes(request.session.role)) {
      return sendError(response, 403, 'Only teaching staff can view all teams.')
    }
    try {
      const result = await database().query(
        'SELECT id, name, repo FROM team ORDER BY name, id',
      )
      return response.json({ teams: result.rows })
    } catch (error) {
      return next(error)
    }
  })

  router.patch('/teams/current', async (request, response, next) => {
    try {
      const db = database()
      const team = await requireStudentTeam(db, request, response, request.session)
      if (!team) return undefined
      if (!isRepo(request.body?.repo)) return sendError(response, 400, 'Repository must be written as owner/name.')
      const result = await db.query(
        'UPDATE team SET repo = $1 WHERE id = $2 RETURNING id, name, repo',
        [request.body.repo, team.id],
      )
      return response.json({ team: result.rows[0] })
    } catch (error) {
      return next(error)
    }
  })

  router.post('/sprints', async (request, response, next) => {
    try {
      const db = database()
      const team = await requireStudentTeam(db, request, response, request.session)
      if (!team) return undefined
      const { start, end } = request.body ?? {}
      if (!isDay(start) || !isDay(end)) return sendError(response, 400, 'Choose valid sprint start and end dates.')
      if (end < start) return sendError(response, 400, 'Sprint must end on or after its start date.')
      const sprint = await transaction(db, async (client) => {
        await client.query('SELECT id FROM team WHERE id = $1 FOR UPDATE', [team.id])
        const overlap = await client.query(
          'SELECT 1 FROM sprint WHERE team_id = $1 AND start_date <= $3 AND end_date >= $2 LIMIT 1',
          [team.id, start, end],
        )
        if (overlap.rowCount) return { error: 'Sprint dates overlap an existing sprint.' }
        const result = await client.query(
          `INSERT INTO sprint (team_id, number, start_date, end_date)
           SELECT $1, COALESCE(MAX(number), 0) + 1, $2, $3
           FROM sprint WHERE team_id = $1
           RETURNING id, number, start_date AS start, end_date AS "end"`,
          [team.id, start, end],
        )
        return { sprint: result.rows[0] }
      })
      if (sprint.error) return sendError(response, 400, sprint.error)
      return response.status(201).json(sprint)
    } catch (error) {
      return next(error)
    }
  })

  router.post('/tasks', async (request, response, next) => {
    try {
      const db = database()
      const team = await requireStudentTeam(db, request, response, request.session)
      if (!team) return undefined
      const parsed = normalizeTaskInput(request.body)
      if (parsed.error) return sendError(response, 400, parsed.error)
      const fields = parsed.value
      const referenceError = await validateTaskReferences(db, team, fields)
      if (referenceError) return sendError(response, 400, referenceError)
      const task = await transaction(db, async (client) => {
        await client.query('SELECT id FROM team WHERE id = $1 FOR UPDATE', [team.id])
        const existing = await client.query('SELECT key FROM task WHERE team_id = $1', [team.id])
        let max = 0
        for (const row of existing.rows) {
          const match = /^SP-(\d+)$/i.exec(row.key)
          if (match) max = Math.max(max, Number(match[1]))
        }
        const key = `SP-${max + 1}`
        const inserted = await client.query(
          `INSERT INTO task (team_id, key, sprint_id, assignee_id, title, type, points, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
          [team.id, key, fields.sprintId, fields.assigneeId, fields.title, fields.type, fields.points, fields.status],
        )
        await setTaskCriteria(client, inserted.rows[0].id, fields.criteria)
        return readTask(client, team.id, key)
      })
      return response.status(201).json({ task })
    } catch (error) {
      return next(error)
    }
  })

  router.patch('/tasks/:key', async (request, response, next) => {
    try {
      const db = database()
      const team = await requireStudentTeam(db, request, response, request.session)
      if (!team) return undefined
      const parsed = normalizeTaskInput(request.body, true)
      if (parsed.error) return sendError(response, 400, parsed.error)
      const fields = parsed.value
      if (!Object.keys(fields).length) return sendError(response, 400, 'Provide at least one task change.')
      const referenceError = await validateTaskReferences(db, team, fields)
      if (referenceError) return sendError(response, 400, referenceError)
      const result = await transaction(db, async (client) => {
        const found = await client.query(
          'SELECT id FROM task WHERE team_id = $1 AND key = $2 FOR UPDATE',
          [team.id, request.params.key],
        )
        if (!found.rowCount) return null
        const mapping = {
          title: 'title',
          type: 'type',
          points: 'points',
          assigneeId: 'assignee_id',
          sprintId: 'sprint_id',
          status: 'status',
        }
        const entries = Object.entries(fields).filter(([field]) => mapping[field])
        if (entries.length) {
          const assignments = entries.map(([field], index) => `${mapping[field]} = $${index + 2}`)
          await client.query(
            `UPDATE task SET ${assignments.join(', ')} WHERE id = $1`,
            [found.rows[0].id, ...entries.map(([, value]) => value)],
          )
        }
        if (Object.hasOwn(fields, 'criteria')) {
          await setTaskCriteria(client, found.rows[0].id, fields.criteria)
        }
        return readTask(client, team.id, request.params.key)
      })
      return result
        ? response.json({ task: result })
        : sendError(response, 404, 'Task not found.')
    } catch (error) {
      return next(error)
    }
  })

  router.put('/criteria', async (request, response, next) => {
    try {
      const db = database()
      const team = await requireStudentTeam(db, request, response, request.session)
      if (!team) return undefined
      const incoming = request.body?.criteria
      if (!Array.isArray(incoming) || incoming.length > 100
        || incoming.some((item) => !item || typeof item.name !== 'string'
          || !item.name.trim() || item.name.trim().length > 100)) {
        return sendError(response, 400, 'Provide rubric criteria with names from 1 to 100 characters.')
      }
      const names = incoming.map((item) => item.name.trim().toLowerCase())
      if (new Set(names).size !== names.length) return sendError(response, 400, 'Rubric criterion names must be unique.')
      const criteria = await transaction(db, async (client) => {
        const existing = await client.query(
          'SELECT id FROM rubric_criterion WHERE course_id = $1',
          [team.course_id],
        )
        const existingIds = new Set(existing.rows.map((row) => String(row.id)))
        const keep = []
        for (const item of incoming) {
          const name = item.name.trim()
          if (validId(item.id) && existingIds.has(String(item.id))) {
            await client.query(
              'UPDATE rubric_criterion SET name = $1 WHERE id = $2 AND course_id = $3',
              [name, idValue(item.id), team.course_id],
            )
            keep.push(idValue(item.id))
          } else {
            const inserted = await client.query(
              'INSERT INTO rubric_criterion (course_id, name) VALUES ($1, $2) RETURNING id',
              [team.course_id, name],
            )
            keep.push(inserted.rows[0].id)
          }
        }
        await client.query(
          `DELETE FROM rubric_criterion WHERE course_id = $1
           AND NOT (id = ANY($2::bigint[]))`,
          [team.course_id, keep],
        )
        const result = await client.query(
          'SELECT id, name FROM rubric_criterion WHERE course_id = $1 ORDER BY id',
          [team.course_id],
        )
        return result.rows
      })
      return response.json({ criteria })
    } catch (error) {
      return next(error)
    }
  })

  router.post('/ai-log', async (request, response, next) => {
    try {
      const db = database()
      const team = await requireStudentTeam(db, request, response, request.session)
      if (!team) return undefined
      const { taskKey, tool, purpose, verified = false, check = '' } = request.body ?? {}
      if (typeof taskKey !== 'string' || !taskKey || typeof tool !== 'string' || !tool.trim()
        || typeof purpose !== 'string' || !purpose.trim() || typeof verified !== 'boolean'
        || typeof check !== 'string' || (verified && !check.trim())) {
        return sendError(response, 400, 'Provide a task, AI tool, purpose, and verification details when verified.')
      }
      const task = await db.query(
        'SELECT id FROM task WHERE team_id = $1 AND key = $2',
        [team.id, taskKey],
      )
      if (!task.rowCount) return sendError(response, 404, 'Task not found.')
      const result = await db.query(
        `INSERT INTO ai_usage (task_id, user_id, tool, purpose, verified, verification_check)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, user_id AS "userId", tool, purpose, verified,
                   verification_check AS "check", created_at AS "createdAt"`,
        [task.rows[0].id, team.user_id, tool.trim(), purpose.trim(), verified, check.trim()],
      )
      return response.status(201).json({
        entry: { ...result.rows[0], taskKey },
      })
    } catch (error) {
      return next(error)
    }
  })

  router.delete('/ai-log/:id', async (request, response, next) => {
    try {
      const db = database()
      const team = await requireStudentTeam(db, request, response, request.session)
      if (!team) return undefined
      if (!validId(request.params.id)) return sendError(response, 400, 'Choose a valid AI log entry.')
      const result = await db.query(
        `DELETE FROM ai_usage a USING task t
         WHERE a.task_id = t.id AND a.id = $1 AND t.team_id = $2`,
        [request.params.id, team.id],
      )
      if (!result.rowCount) return sendError(response, 404, 'AI log entry not found.')
      return response.json({ ok: true })
    } catch (error) {
      return next(error)
    }
  })

  router.put('/checkins', async (request, response, next) => {
    try {
      const db = database()
      const team = await requireStudentTeam(db, request, response, request.session)
      if (!team) return undefined
      const { sprintId, submit, entries } = request.body ?? {}
      if (!validId(sprintId) || typeof submit !== 'boolean' || !Array.isArray(entries)) {
        return sendError(response, 400, 'Provide a sprint and check-in entries.')
      }
      const sprint = await db.query(
        'SELECT id FROM sprint WHERE id = $1 AND team_id = $2',
        [idValue(sprintId), team.id],
      )
      if (!sprint.rowCount) return sendError(response, 404, 'Sprint not found.')
      if (submit) {
        const openSprint = await db.query(
          `SELECT 1 FROM sprint
           WHERE id = $1 AND team_id = $2 AND CURRENT_DATE BETWEEN start_date AND end_date`,
          [idValue(sprintId), team.id],
        )
        if (!openSprint.rowCount) {
          return sendError(response, 400, 'This sprint check-in is not open.')
        }
      }
      const members = await db.query(
        'SELECT user_id FROM team_member WHERE team_id = $1',
        [team.id],
      )
      const memberIds = new Set(members.rows.map((row) => String(row.user_id)))
      const teammates = [...memberIds].filter((id) => id !== String(team.user_id))
      const seen = new Set()
      for (const entry of entries) {
        if (!entry || !validId(entry.rateeId)) return sendError(response, 400, 'Choose valid teammates for the check-in.')
        const rateeId = idValue(entry.rateeId)
        if (!memberIds.has(String(rateeId)) || String(rateeId) === String(team.user_id) || seen.has(String(rateeId))) {
          return sendError(response, 400, 'Check-ins must rate each teammate once and cannot rate yourself.')
        }
        seen.add(String(rateeId))
        if (entry.rating != null && (!Number.isInteger(entry.rating) || entry.rating < 1 || entry.rating > 5)) {
          return sendError(response, 400, 'Ratings must be whole numbers from 1 to 5.')
        }
        if (typeof (entry.comment ?? '') !== 'string' || (entry.comment ?? '').length > 500) {
          return sendError(response, 400, 'Check-in comments must be 500 characters or fewer.')
        }
        if (submit && (entry.rating == null || !entry.comment.trim())) {
          return sendError(response, 400, 'Rate every teammate and add a comment before submitting.')
        }
      }
      if (seen.size !== teammates.length) return sendError(response, 400, 'Include one check-in for every teammate.')
      const checkins = await transaction(db, async (client) => {
        await client.query(
          'DELETE FROM peer_checkin WHERE sprint_id = $1 AND rater_id = $2',
          [sprint.rows[0].id, team.user_id],
        )
        for (const entry of entries) {
          await client.query(
            `INSERT INTO peer_checkin (sprint_id, rater_id, ratee_id, rating, comment, status)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              sprint.rows[0].id,
              team.user_id,
              idValue(entry.rateeId),
              entry.rating ?? null,
              (entry.comment ?? '').trim(),
              submit ? 'submitted' : 'draft',
            ],
          )
        }
        return loadTeamCheckins(client, team.id)
      })
      return response.json({ checkins })
    } catch (error) {
      return next(error)
    }
  })

  return router
}

export default createTeamDataRouter
