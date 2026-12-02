import { describe, expect, it } from 'vitest'
import { attentionPoints, teamSummary } from './teamsOverview.js'
import { linkWork, sprintSummary } from './contribution.js'
import { authorize, ALL_TEAMS } from './access.js'
import { DEMO_TEAMS, demoTeamData, demoTeamName } from '../data/demoTeams.js'
import { SAMPLE_TASKS } from '../data/sampleData.js'

// A small team, counted by hand
const team = {
  members: [{ id: 1, name: 'Ana' }, { id: 2, name: 'Ben' }],
  sprints: [{ id: 5, number: 1, start: '2026-11-23', end: '2026-12-02' }],
  criteria: [{ id: 1, name: 'Design' }, { id: 2, name: 'Testing' }],
  tasks: [
    { key: 'SP-1', sprintId: 5, assigneeId: 1, points: 3, status: 'done', criteria: [1] },
    { key: 'SP-2', sprintId: 5, assigneeId: 2, points: 5, status: 'todo', criteria: [] },
  ],
  aiLog: [{ id: 1, taskKey: 'SP-1', userId: 1 }],
  checkins: [],
  commits: [
    { sha: 'aaaaaaa1', authorId: 1, message: 'SP-1 layout', date: '2026-11-24T10:00' },
    { sha: 'bbbbbbb2', authorId: 2, message: 'quick fix', date: '2026-12-02T20:00' }, // last 20%, no key
  ],
  pullRequests: [],
}

describe('All teams page (FR7, SP-12)', () => {
  it('sums up a team\'s current sprint, as the dashboard counts it', () => {
    const summary = teamSummary(team, new Date('2026-12-01T12:00:00'))
    expect(summary).toMatchObject({
      members: 2,
      points: { done: 3, total: 8 },
      rubric: { covered: 1, total: 2, missing: ['Testing'] },
      linkedCommits: 1,
      unlinked: 1,
      aiEntries: 1,
      lateMembers: ['Ben'],
    })
    expect(summary.sprint.number).toBe(1)
  })

  it('lists what a TA should look at, or nothing', () => {
    const summary = teamSummary(team, new Date('2026-12-01T12:00:00'))
    expect(attentionPoints(summary)).toEqual(['No task for: Testing', '1 unlinked commit or PR', 'Late burst: Ben'])
    const tidy = { ...summary, rubric: { covered: 2, total: 2, missing: [] }, unlinked: 0, lateMembers: [] }
    expect(attentionPoints(tidy)).toEqual([])
  })

  it('handles a new team with no sprint yet', () => {
    const summary = teamSummary({ ...team, sprints: [], tasks: [] })
    expect(summary.points).toBeNull()
    expect(attentionPoints(summary)).toContain('No sprint planned yet')
  })

  it('gives the same numbers as the dashboard for each demo team', () => {
    const today = new Date('2026-12-07T14:00:00')
    for (const { id } of DEMO_TEAMS) {
      const data = demoTeamData(id)
      const summary = teamSummary(data, today)
      const work = linkWork(data.commits, data.pullRequests, data.tasks)
      const dashboard = sprintSummary({ sprint: summary.sprint, tasks: data.tasks, work, aiLog: data.aiLog })
      expect(summary.points).toEqual({ done: dashboard.pointsDone.value, total: dashboard.pointsDone.total })
      expect(summary.unlinked).toBe(dashboard.unlinked.value)
      expect(summary.linkedCommits).toBe(dashboard.linkedCommits.value)
    }
  })

  it('shows Team Alpha as the seeded sample team and keeps TAs read-only on it (T7)', () => {
    expect(demoTeamName('alpha24')).toBe('Team Alpha')
    expect(demoTeamData('alpha24').tasks).toBe(SAMPLE_TASKS)
    const ta = { githubId: 'demo', role: 'ta', team: { id: ALL_TEAMS, name: 'All teams' } }
    expect(authorize(ta, { action: 'read', teamId: 'alpha24' }).ok).toBe(true)
    expect(authorize(ta, { action: 'update', teamId: 'alpha24' }).ok).toBe(false)
  })
})
