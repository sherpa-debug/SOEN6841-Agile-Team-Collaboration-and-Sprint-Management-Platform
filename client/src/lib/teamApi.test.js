import { afterEach, describe, expect, it } from 'vitest'
import {
  addAiEntryOnServer,
  createSprintOnServer,
  createTaskOnServer,
  currentSprintId,
  fetchAllTeams,
  fetchTeamData,
  normalizeTeamData,
  removeAiEntryOnServer,
  saveCheckinsOnServer,
  saveTeamRepoOnServer,
  updateTaskOnServer,
} from './teamApi.js'
import { linkWork } from './contribution.js'

// A stand-in for the API: records every request and answers with `reply`
function fakeServer(reply, status = 200) {
  const calls = []
  globalThis.fetch = async (path, options = {}) => {
    calls.push({ path, method: options.method, body: options.body ? JSON.parse(options.body) : undefined })
    return { ok: status < 400, status, json: async () => reply }
  }
  return calls
}

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

// What PostgreSQL gives back: BIGINT ids as strings, DATE and TIMESTAMPTZ as full timestamps
const fromServer = {
  team: { id: '3', name: 'SprintProof Team' },
  currentUserId: '11',
  members: [{ id: '11', name: 'Moncef', login: 'moncef-bhfn' }, { id: '12', name: null, login: 'zxm14' }],
  sprints: [
    { id: '8', number: 2, start: '2026-11-23T00:00:00.000Z', end: '2026-12-06T00:00:00.000Z' },
    { id: '7', number: 1, start: '2026-11-09', end: '2026-11-22' },
  ],
  criteria: [{ id: '1', name: 'Design' }],
  tasks: [{ key: 'SP-2', title: 'Sprint board', sprintId: '7', assigneeId: '11', type: 'Design', points: '8', status: 'done', criteria: ['1'] }],
  aiLog: [{ id: '5', taskKey: 'SP-2', userId: '11', tool: 'Claude', purpose: 'Board draft', verified: true, check: 'T2 passes', createdAt: '2026-11-17T15:00:00.000Z' }],
  checkins: [{ id: '9', sprintId: '7', raterId: '11', rateeId: '12', rating: '4', comment: 'Set up the repo', status: 'submitted' }],
  commits: [{ sha: 'abc1234def', authorId: '11', message: 'board layout', taskKey: 'SP-2', date: '2026-11-17T18:30:00Z' }],
  pullRequests: [{ number: '1', authorId: '11', taskKey: 'SP-2', date: '2026-11-17T18:35:00Z' }],
}

describe('loading a team from the API', () => {
  it('turns ids into numbers and dates into "YYYY-MM-DD", so the screens can compare them', () => {
    const data = normalizeTeamData(fromServer)
    expect(data.currentUserId).toBe(11)
    expect(data.members.map((m) => m.id)).toEqual([11, 12])
    expect(data.members[1].name).toBe('zxm14') // no name on GitHub: the login is shown
    expect(data.sprints).toEqual([
      { id: 7, number: 1, start: '2026-11-09', end: '2026-11-22' },
      { id: 8, number: 2, start: '2026-11-23', end: '2026-12-06' },
    ]) // sorted by sprint number
    expect(data.tasks[0]).toMatchObject({ sprintId: 7, assigneeId: 11, points: 8, criteria: [1] })
    expect(data.aiLog[0]).toMatchObject({ id: 5, userId: 11, createdAt: '2026-11-17' })
    expect(data.checkins[0]).toMatchObject({ sprintId: 7, raterId: 11, rateeId: 12, rating: 4 })
    expect(data.pullRequests[0]).toMatchObject({ number: 1, authorId: 11, title: 'Pull request #1' })
  })

  it('gives empty lists when the server leaves a field out', () => {
    const data = normalizeTeamData({})
    expect(data.tasks).toEqual([])
    expect(data.members).toEqual([])
    expect(data.currentUserId).toBeNull()
  })

  it('asks for the signed-in team, or for one team when a TA picks it', async () => {
    const calls = fakeServer(fromServer)
    await fetchTeamData()
    await fetchTeamData('3')
    expect(calls.map((c) => c.path)).toEqual(['/api/team-data', '/api/team-data?team=3'])
  })

  it('loads every team for a TA: the list, then each team', async () => {
    const calls = []
    globalThis.fetch = async (path) => {
      calls.push(path)
      const reply = path === '/api/teams' ? { teams: [{ id: '3', name: 'SprintProof Team' }, { id: '4', name: 'Team Nova' }] } : fromServer
      return { ok: true, status: 200, json: async () => reply }
    }
    const teams = await fetchAllTeams()
    expect(calls).toEqual(['/api/teams', '/api/team-data?team=3', '/api/team-data?team=4'])
    expect(teams.map((t) => [t.id, t.name])).toEqual([[3, 'SprintProof Team'], [4, 'Team Nova']])
    expect(teams[0].data.members).toHaveLength(2)
  })

  it('passes the server\'s error message on', async () => {
    fakeServer({ error: 'Students can only reach their own team.' }, 403)
    let message = ''
    try {
      await fetchTeamData('4')
    } catch (error) {
      message = error.message
    }
    expect(message).toBe('Students can only reach their own team.')
  })

  it('links synced work by the key the server found, even when the message has none (T4)', () => {
    const data = normalizeTeamData(fromServer)
    const work = linkWork(data.commits, data.pullRequests, data.tasks)
    expect(work.map((w) => w.taskKey)).toEqual(['SP-2', 'SP-2'])
  })
})

describe('opening on the right sprint', () => {
  const sprints = normalizeTeamData(fromServer).sprints

  it('opens the sprint running today', () => {
    expect(currentSprintId(sprints, new Date('2026-11-25T12:00:00'))).toBe(8)
  })

  it('after the last sprint, opens the last one; before the first, the first one', () => {
    expect(currentSprintId(sprints, new Date('2026-12-10T12:00:00'))).toBe(8)
    expect(currentSprintId(sprints, new Date('2026-11-01T12:00:00'))).toBe(7)
    expect(currentSprintId([], new Date())).toBeNull()
  })
})

describe('saving changes on the server', () => {
  it('creates a task without a key (the server gives it) and reads back the saved task', async () => {
    const calls = fakeServer({ task: { key: 'SP-19', title: 'Demo video', sprintId: '8', assigneeId: '11', points: 3, criteria: [] } })
    const task = await createTaskOnServer({ title: 'Demo video', sprintId: 8, assigneeId: 11, points: 3 })
    expect(calls[0]).toEqual({ path: '/api/tasks', method: 'POST', body: { title: 'Demo video', sprintId: 8, assigneeId: 11, points: 3 } })
    expect(task).toMatchObject({ key: 'SP-19', sprintId: 8, assigneeId: 11 })
  })

  it('creates a sprint: the server gives its id and number', async () => {
    const calls = fakeServer({ sprint: { id: '9', number: 3, start: '2026-12-08T00:00:00.000Z', end: '2026-12-21' } })
    const sprint = await createSprintOnServer({ start: '2026-12-08', end: '2026-12-21' })
    expect(calls[0]).toEqual({ path: '/api/sprints', method: 'POST', body: { start: '2026-12-08', end: '2026-12-21' } })
    expect(sprint).toEqual({ id: 9, number: 3, start: '2026-12-08', end: '2026-12-21' })
  })

  it('links the team to its GitHub repository', async () => {
    const calls = fakeServer({ team: { id: '3', name: 'SprintProof Team', repo: 'sherpa-debug/sprintproof' } })
    const team = await saveTeamRepoOnServer('sherpa-debug/sprintproof')
    expect(calls[0]).toEqual({ path: '/api/teams/current', method: 'PATCH', body: { repo: 'sherpa-debug/sprintproof' } })
    expect(team).toEqual({ id: 3, name: 'SprintProof Team', repo: 'sherpa-debug/sprintproof' })
    expect(normalizeTeamData({ team: { id: '3', name: 'X', repo: '' } }).team.repo).toBeNull()
  })

  it('sends only the changed fields of a task', async () => {
    const calls = fakeServer({ task: { key: 'SP-2', status: 'done', sprintId: '7', criteria: [] } })
    await updateTaskOnServer('SP-2', { status: 'done' })
    expect(calls[0]).toEqual({ path: '/api/tasks/SP-2', method: 'PATCH', body: { status: 'done' } })
  })

  it('adds and removes AI log entries', async () => {
    const calls = fakeServer({ entry: { id: '6', taskKey: 'SP-2', userId: '11', tool: 'Claude', purpose: 'Tests', verified: false } })
    const entry = await addAiEntryOnServer({ taskKey: 'SP-2', userId: 11, tool: 'Claude', purpose: 'Tests', verified: false, check: '' })
    await removeAiEntryOnServer(6)
    expect(entry).toMatchObject({ id: 6, userId: 11, check: '' })
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /api/ai-log', 'DELETE /api/ai-log/6'])
  })

  it('saves a check-in and reads back the team\'s check-ins', async () => {
    const calls = fakeServer({ checkins: fromServer.checkins })
    const entries = [{ rateeId: 12, rating: 4, comment: 'Set up the repo' }]
    const checkins = await saveCheckinsOnServer({ sprintId: 7, entries, submit: true })
    expect(calls[0]).toEqual({ path: '/api/checkins', method: 'PUT', body: { sprintId: 7, entries, submit: true } })
    expect(checkins[0]).toMatchObject({ raterId: 11, rateeId: 12, rating: 4 })
  })
})
