// Seed for SP-21: loads our own team into the database, so the online app and the GitHub sync
// have a real team to work with. The members, sprints, rubric, tasks and AI log come from the same
// files that demo mode shows (client/src/data), so the two always agree.
//
// Safe to run again: every statement is an upsert, so a second run updates the rows instead of
// duplicating them. Values only ever go in as parameters, never into the SQL text.
import { randomBytes } from 'node:crypto'
import { MEMBERS, SAMPLE_CRITERIA, SPRINTS } from '../../../client/src/data/sampleData.js'
import { DEMO_AI_LOG, DEMO_TASKS } from '../../../client/src/data/demoData.js'

export const COURSE = { name: 'SOEN 6841 Software Project Management', term: 'Fall 2026' }
export const TEAM_NAME = 'SprintProof Team'
export const REPO = 'sherpa-debug/SOEN6841-Agile-Team-Collaboration-and-Sprint-Management-Platform'

// GitHub login of each member, in the order of MEMBERS (Moncef, Ming, Anusha, Tanzir). A person who
// signs in with a different login would get a second account, so check these and override them with
// SEED_LOGINS="login1,login2,login3,login4" when one is wrong.
export const DEFAULT_LOGINS = ['moncef-bhfn', 'zxm14', 'sherpa-debug', 'siphant']

export function buildSeed({ repo = REPO, logins = DEFAULT_LOGINS } = {}) {
  if (logins.length !== MEMBERS.length) throw new Error(`Give ${MEMBERS.length} GitHub logins, one per member.`)
  const loginOf = new Map(MEMBERS.map((member, i) => [member.id, logins[i].trim().toLowerCase()]))
  const sprintNumbers = new Set(SPRINTS.map((sprint) => sprint.id))
  const criterionIds = new Set(SAMPLE_CRITERIA.map((criterion) => criterion.id))
  const keys = new Set(DEMO_TASKS.map((task) => task.key))

  for (const task of DEMO_TASKS) {
    if (!sprintNumbers.has(task.sprintId)) throw new Error(`${task.key} is in an unknown sprint.`)
    if (!loginOf.has(task.assigneeId)) throw new Error(`${task.key} has an unknown assignee.`)
    for (const id of task.criteria) if (!criterionIds.has(id)) throw new Error(`${task.key} has an unknown rubric criterion.`)
  }
  for (const entry of DEMO_AI_LOG) {
    if (!keys.has(entry.taskKey)) throw new Error(`An AI log row points at an unknown task, ${entry.taskKey}.`)
  }

  return {
    course: COURSE,
    team: { name: TEAM_NAME, repo },
    members: MEMBERS.map((member) => ({ id: member.id, name: member.name, login: loginOf.get(member.id) })),
    criteria: SAMPLE_CRITERIA.map(({ id, name }) => ({ id, name })),
    sprints: SPRINTS.map((sprint) => ({ id: sprint.id, number: sprint.number, start: sprint.start, end: sprint.end })),
    tasks: DEMO_TASKS.map((task) => ({ ...task })),
    aiLog: DEMO_AI_LOG.map((entry) => ({ ...entry })),
  }
}

// `query(sql, params)` runs one statement and returns its rows. The caller wraps the whole run in
// one transaction, so a failure leaves nothing half-loaded.
export async function runSeed(query, seed, { inviteCode = randomBytes(5).toString('hex').toUpperCase() } = {}) {
  const [existingCourse] = await query(`SELECT id FROM course WHERE name = $1 AND term = $2 ORDER BY id LIMIT 1`, [seed.course.name, seed.course.term])
  const courseId = existingCourse
    ? existingCourse.id
    : (await query(`INSERT INTO course (name, term) VALUES ($1, $2) RETURNING id`, [seed.course.name, seed.course.term]))[0].id

  const [existingTeam] = await query(`SELECT id FROM team WHERE course_id = $1 AND name = $2 ORDER BY id LIMIT 1`, [courseId, seed.team.name])
  let teamId
  if (existingTeam) {
    teamId = existingTeam.id
    await query(`UPDATE team SET repo = $2 WHERE id = $1`, [teamId, seed.team.repo])
  } else {
    teamId = (await query(`INSERT INTO team (course_id, name, repo, invite_code) VALUES ($1, $2, $3, $4) RETURNING id`, [courseId, seed.team.name, seed.team.repo, inviteCode]))[0].id
  }

  // Members: an account created here has no GitHub id yet; the first real sign-in with the same
  // login claims it (see routes/auth.js), so nobody ends up with two accounts.
  const userIds = new Map()
  for (const member of seed.members) {
    const [user] = await query(
      `INSERT INTO app_user (github_login, name, role) VALUES ($1, $2, 'student')
       ON CONFLICT (github_login) DO UPDATE SET name = COALESCE(app_user.name, EXCLUDED.name)
       RETURNING id`,
      [member.login, member.name],
    )
    userIds.set(member.id, user.id)
    await query(`INSERT INTO team_member (team_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [teamId, user.id])
  }

  const criterionIds = new Map()
  for (const criterion of seed.criteria) {
    const [row] = await query(
      `INSERT INTO rubric_criterion (course_id, name) VALUES ($1, $2) ON CONFLICT (course_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [courseId, criterion.name],
    )
    criterionIds.set(criterion.id, row.id)
  }

  const sprintIds = new Map()
  for (const sprint of seed.sprints) {
    const [row] = await query(
      `INSERT INTO sprint (team_id, number, start_date, end_date) VALUES ($1, $2, $3, $4)
       ON CONFLICT (team_id, number) DO UPDATE SET start_date = EXCLUDED.start_date, end_date = EXCLUDED.end_date
       RETURNING id`,
      [teamId, sprint.number, sprint.start, sprint.end],
    )
    sprintIds.set(sprint.id, row.id)
  }

  const taskIds = new Map()
  for (const task of seed.tasks) {
    const [row] = await query(
      `INSERT INTO task (team_id, key, sprint_id, assignee_id, title, type, points, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (team_id, key) DO UPDATE SET
         sprint_id = EXCLUDED.sprint_id, assignee_id = EXCLUDED.assignee_id,
         title = EXCLUDED.title, type = EXCLUDED.type,
         points = EXCLUDED.points, status = EXCLUDED.status
       RETURNING id`,
      [teamId, task.key, sprintIds.get(task.sprintId), userIds.get(task.assigneeId), task.title, task.type, task.points, task.status],
    )
    taskIds.set(task.key, row.id)
    for (const criterionId of task.criteria) {
      await query(`INSERT INTO task_criterion (task_id, criterion_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [row.id, criterionIds.get(criterionId)])
    }
  }

  let aiRows = 0
  for (const entry of seed.aiLog) {
    const rows = await query(
      `INSERT INTO ai_usage (task_id, user_id, tool, purpose, verified, verification_check, created_at)
       SELECT $1, $2, $3, $4, $5, $6, $7
       WHERE NOT EXISTS (SELECT 1 FROM ai_usage WHERE task_id = $1 AND tool = $3 AND purpose = $4)
       RETURNING id`,
      [taskIds.get(entry.taskKey), userIds.get(entry.userId) ?? null, entry.tool, entry.purpose, entry.verified, entry.verified ? entry.check : '', entry.createdAt],
    )
    aiRows += rows.length
  }

  return { teamId, repo: seed.team.repo, members: seed.members.length, sprints: seed.sprints.length, tasks: seed.tasks.length, aiRowsAdded: aiRows }
}
