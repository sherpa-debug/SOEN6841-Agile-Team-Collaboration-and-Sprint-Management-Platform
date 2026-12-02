// The team's data on the server (Sprint 2: connect the screens to the API).
// One call loads everything a team's screens show; each change is one small call.
// The routes and the shapes they return are listed in docs/data-api.md.
import { apiRequest } from './api.js'

// ---- Loading ----

// Every field the screens read, with the server's values cleaned up (see normalizeTeamData)
export async function fetchTeamData(teamId) {
  const query = teamId == null ? '' : `?team=${encodeURIComponent(teamId)}`
  return normalizeTeamData(await apiRequest(`/api/team-data${query}`))
}

// TAs and instructors: every team of the course, each loaded like one team (FR7, SP-12)
export async function fetchAllTeams() {
  const { teams } = await apiRequest('/api/teams')
  return Promise.all(
    list(teams).map(async (team) => ({ id: toId(team.id), name: team.name, data: await fetchTeamData(toId(team.id)) })),
  )
}

// PostgreSQL sends BIGINT ids as strings ("3") and dates as full timestamps.
// The screens compare ids with === and read days as "YYYY-MM-DD", so both are fixed here, once.
const toId = (value) => (value == null || value === '' ? null : Number(value))
const toDay = (value) => (value ? String(value).slice(0, 10) : null)
const list = (value) => (Array.isArray(value) ? value : [])

export function normalizeTeamData(data = {}) {
  return {
    team: data.team ? { ...data.team, id: toId(data.team.id), repo: data.team.repo || null } : null,
    currentUserId: toId(data.currentUserId),
    members: list(data.members).map((m) => ({ ...m, id: toId(m.id), name: m.name || m.login || 'Unknown' })),
    sprints: list(data.sprints).map(normalizeSprint).sort((a, b) => a.number - b.number),
    criteria: list(data.criteria).map(normalizeCriterion),
    tasks: list(data.tasks).map(normalizeTask),
    aiLog: list(data.aiLog).map(normalizeAiEntry),
    checkins: list(data.checkins).map(normalizeCheckin),
    sync: normalizeSync(data.sync),
    commits: list(data.commits).map((c) => ({ ...c, authorId: toId(c.authorId), message: c.message ?? '' })),
    pullRequests: list(data.pullRequests).map((p) => ({
      ...p,
      number: Number(p.number),
      authorId: toId(p.authorId),
      title: p.title || `Pull request #${p.number}`,
    })),
  }
}

const normalizeCriterion = (c) => ({ ...c, id: toId(c.id) })

// When the GitHub sync last ran for the team (sync_state), or null when the server leaves it out
const normalizeSync = (s) =>
  s ? { lastSyncAt: s.lastSyncAt ?? null, status: s.status ?? (s.lastSyncAt ? 'ok' : 'never'), lastError: s.lastError ?? '' } : null

export const normalizeSprint = (s) => ({ ...s, id: toId(s.id), number: Number(s.number), start: toDay(s.start), end: toDay(s.end) })

export function normalizeTask(t) {
  return {
    ...t,
    sprintId: toId(t.sprintId),
    assigneeId: toId(t.assigneeId),
    points: Number(t.points ?? 0),
    criteria: list(t.criteria).map(toId),
  }
}

export function normalizeAiEntry(e) {
  return { ...e, id: toId(e.id), userId: toId(e.userId), verified: Boolean(e.verified), check: e.check ?? '', createdAt: toDay(e.createdAt) }
}

export function normalizeCheckin(c) {
  return { ...c, sprintId: toId(c.sprintId), raterId: toId(c.raterId), rateeId: toId(c.rateeId), rating: c.rating == null ? null : Number(c.rating) }
}

// The sprint running today, or else the last one that has started, or else the first one
export function currentSprintId(sprints, today = new Date()) {
  if (!sprints.length) return null
  const day = today.toLocaleDateString('en-CA') // "YYYY-MM-DD" in the user's time zone
  const running = sprints.find((s) => s.start <= day && day <= s.end)
  if (running) return running.id
  const started = sprints.filter((s) => s.start <= day)
  return (started.at(-1) ?? sprints[0]).id
}

// ---- Changes ----

// Link the team to its GitHub repository ("owner/name"), which the sync then reads
export async function saveTeamRepoOnServer(repo) {
  const { team } = await apiRequest('/api/teams/current', { method: 'PATCH', body: { repo } })
  return { ...team, id: toId(team.id), repo: team.repo || null }
}

// The server gives the sprint its id and its number
export async function createSprintOnServer({ start, end }) {
  const { sprint } = await apiRequest('/api/sprints', { method: 'POST', body: { start, end } })
  return normalizeSprint(sprint)
}

export async function createTaskOnServer(fields) {
  const { task } = await apiRequest('/api/tasks', { method: 'POST', body: fields })
  return normalizeTask(task)
}

export async function updateTaskOnServer(key, changes) {
  const { task } = await apiRequest(`/api/tasks/${encodeURIComponent(key)}`, { method: 'PATCH', body: changes })
  return normalizeTask(task)
}

export async function saveCriteriaOnServer(criteria) {
  const result = await apiRequest('/api/criteria', { method: 'PUT', body: { criteria } })
  return list(result.criteria).map(normalizeCriterion)
}

export async function addAiEntryOnServer(fields) {
  const { entry } = await apiRequest('/api/ai-log', { method: 'POST', body: fields })
  return normalizeAiEntry(entry)
}

export async function removeAiEntryOnServer(id) {
  await apiRequest(`/api/ai-log/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

// entries: [{ rateeId, rating, comment }]. Returns every check-in of the team, as the server now has them.
export async function saveCheckinsOnServer({ sprintId, entries, submit }) {
  const result = await apiRequest('/api/checkins', { method: 'PUT', body: { sprintId, entries, submit } })
  return list(result.checkins).map(normalizeCheckin)
}
