// "Set up your team" checklist on a new team's board (NFR1: a team is set up in 10 minutes or less).
// Each step ticks itself as soon as the team has done it.
export function setupSteps({ repo, criteria, sprints, members, tasks }) {
  return [
    { id: 'repo', label: 'Link your GitHub repository', action: 'Link repository', done: Boolean(repo) },
    { id: 'rubric', label: 'Enter your course rubric', action: 'Enter rubric', done: criteria.length > 0 },
    { id: 'sprint', label: 'Plan your first sprint', action: 'New sprint', done: sprints.length > 0 },
    { id: 'invite', label: 'Invite your teammates', action: 'Invite', done: members.length > 1 },
    { id: 'task', label: 'Create your first task', action: 'New task', done: tasks.length > 0 },
  ]
}
