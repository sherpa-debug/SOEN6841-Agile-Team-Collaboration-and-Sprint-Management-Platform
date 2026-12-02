// The teams of demo mode (no API). SprintProof Team is our own project, and the changes made to it
// are kept in this browser. Team Alpha is the fixed seeded team the tests use: it resets on reload.
import { MEMBERS, SAMPLE_AI_LOG, SAMPLE_CRITERIA, SAMPLE_TASKS, SPRINTS } from './sampleData.js'
import { SAMPLE_COMMITS, SAMPLE_PULL_REQUESTS } from './sampleWork.js'
import { DEMO_AI_LOG, DEMO_TASKS } from './demoData.js'
import { DEMO_COMMITS, DEMO_PULL_REQUESTS } from './demoWork.js'
import { loadTasks } from '../lib/tasks.js'
import { loadCriteria } from '../lib/rubric.js'
import { loadAiLog } from '../lib/aiLog.js'
import { loadCheckins } from '../lib/checkin.js'
import { loadSprints } from '../lib/sprints.js'

// The same ids as the demo team codes (SPRINT1, ALPHA24 in lib/auth.js)
export const SAVED_DEMO_TEAM = 'sprint1'
export const DEMO_TEAMS = [
  { id: 'sprint1', name: 'SprintProof Team', work: 'snapshot', repo: 'sherpa-debug/SOEN6841-Agile-Team-Collaboration-and-Sprint-Management-Platform' },
  { id: 'alpha24', name: 'Team Alpha', work: 'sample', repo: null }, // shows the "Set up your team" checklist
]

export const demoTeamName = (id) => DEMO_TEAMS.find((t) => t.id === id)?.name ?? 'Demo team'
export const demoTeamRepo = (id) => DEMO_TEAMS.find((t) => t.id === id)?.repo ?? null

// Everything the screens show for one demo team
export function demoTeamData(id) {
  if (id === 'alpha24') {
    return {
      members: MEMBERS,
      sprints: SPRINTS,
      criteria: SAMPLE_CRITERIA,
      tasks: SAMPLE_TASKS,
      aiLog: SAMPLE_AI_LOG,
      checkins: [],
      commits: SAMPLE_COMMITS,
      pullRequests: SAMPLE_PULL_REQUESTS,
    }
  }
  return {
    members: MEMBERS,
    sprints: loadSprints(SPRINTS),
    criteria: loadCriteria(SAMPLE_CRITERIA),
    tasks: loadTasks(DEMO_TASKS),
    aiLog: loadAiLog(DEMO_AI_LOG),
    checkins: loadCheckins([]),
    commits: DEMO_COMMITS,
    pullRequests: DEMO_PULL_REQUESTS,
  }
}
