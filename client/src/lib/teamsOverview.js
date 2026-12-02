// "All teams" page for TAs and instructors (FR7, SP-12): one summary per team, read-only,
// counted with the same rules as the board and the dashboard, so the numbers match when a team is opened.
import { linkWork, memberMeasures, sprintSummary } from './contribution.js'
import { rubricCoverage } from './rubric.js'
import { currentSprintId } from './teamApi.js'

// data: a team as the screens load it ({ members, sprints, criteria, tasks, aiLog, checkins,
// commits, pullRequests }). The sprint shown is the one running today (or the last one).
export function teamSummary(data, today = new Date()) {
  const sprint = data.sprints.find((s) => s.id === currentSprintId(data.sprints, today)) ?? null
  const coverage = rubricCoverage(data.tasks, data.criteria)
  const missing = coverage.filter((c) => !c.covered).map((c) => c.criterion.name)
  const base = {
    members: data.members.length,
    sprint,
    rubric: { covered: coverage.length - missing.length, total: coverage.length, missing },
  }
  if (!sprint) return { ...base, points: null, linkedCommits: 0, unlinked: 0, aiEntries: 0, lateMembers: [] }

  const work = linkWork(data.commits, data.pullRequests, data.tasks)
  const summary = sprintSummary({ sprint, tasks: data.tasks, work, aiLog: data.aiLog })
  const lateMembers = data.members
    .filter((member) => memberMeasures({ member, sprint, tasks: data.tasks, work, aiLog: data.aiLog }).lateShare.flagged)
    .map((member) => member.name)

  return {
    ...base,
    points: { done: summary.pointsDone.value, total: summary.pointsDone.total },
    linkedCommits: summary.linkedCommits.value,
    unlinked: summary.unlinked.value,
    aiEntries: summary.aiEntries.value,
    lateMembers,
  }
}

// What a TA should look at first: rubric criteria with no task, work with no task key, late bursts
export function attentionPoints(summary) {
  const points = []
  if (summary.rubric.missing.length > 0) points.push(`No task for: ${summary.rubric.missing.join(', ')}`)
  if (summary.unlinked > 0) points.push(`${summary.unlinked} unlinked ${summary.unlinked === 1 ? 'commit or PR' : 'commits and PRs'}`)
  if (summary.lateMembers.length > 0) points.push(`Late burst: ${summary.lateMembers.join(', ')}`)
  if (!summary.sprint) points.push('No sprint planned yet')
  return points
}
