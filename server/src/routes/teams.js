// All teams for TAs and instructors (FR7, SP-12): GET /api/teams
//   200 { teams: [{ id, name, repo, memberCount }] }  for a TA or instructor, sorted by name
//   401 without a session, 403 for students and unknown roles (NFR3, T7, T12)
// The All teams page (client/src/components/TeamsOverview.jsx) then loads each team read-only with
// GET /api/team-data?team=<id>. The schema has one course and does not link staff to courses, so
// every team is listed; filter by course here once staff are tied to one.
import { Router } from 'express'
import { getDatabasePool } from '../database.js'
import { requireSession, requireStaff, stripSecrets } from '../auth/access.js'

export function createTeamsRouter({ pool, env = process.env } = {}) {
  const router = Router()
  const database = () => pool || getDatabasePool()

  router.get('/teams', requireSession(env), requireStaff, async (_request, response, next) => {
    try {
      const result = await database().query(
        `SELECT t.id, t.name, t.repo, COUNT(tm.user_id)::int AS "memberCount"
         FROM team t
         LEFT JOIN team_member tm ON tm.team_id = t.id
         GROUP BY t.id
         ORDER BY lower(t.name), t.id`,
      )
      response.set('Cache-Control', 'no-store')
      return response.json({ teams: stripSecrets(result.rows) })
    } catch (error) {
      return next(error)
    }
  })

  return router
}

export default createTeamsRouter
