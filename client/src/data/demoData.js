// What demo mode shows when the API is not running (for example on the GitHub Pages site):
// our own backlog with each task's real status on Dec 2, and the AI uses from AI_LOG.md.
// Commits and pull requests are a snapshot of the repository (demoWork.js).
// The tests use the fixed seeded team in sampleData.js and sampleWork.js instead, so this file
// can follow the project without changing their expected numbers.

// Status from the merged pull requests on GitHub. "In progress" = merged, but not yet running
// on the deployed site.
export const DEMO_TASKS = [
  // Sprint 1 (Nov 9–22)
  { key: 'SP-1', title: 'Repo setup, schema and API skeleton', sprintId: 1, assigneeId: 2, type: 'Implementation', points: 5, criteria: [3], status: 'done' },
  { key: 'SP-2', title: 'Sprint board', sprintId: 1, assigneeId: 1, type: 'Design', points: 8, criteria: [2, 3], status: 'done' },
  { key: 'SP-3', title: 'GitHub sign-in and invite code', sprintId: 1, assigneeId: 2, type: 'Implementation', points: 5, criteria: [3], status: 'in_progress' },
  { key: 'SP-4', title: 'Contribution engine', sprintId: 1, assigneeId: 4, type: 'Implementation', points: 8, criteria: [3], status: 'done' },
  { key: 'SP-5', title: 'Deploy and CI', sprintId: 1, assigneeId: 3, type: 'Testing', points: 3, criteria: [4], status: 'done' },
  { key: 'SP-6', title: 'Rubric tagging', sprintId: 1, assigneeId: 1, type: 'Design', points: 3, criteria: [2], status: 'done' },
  { key: 'SP-7', title: 'Task-key linking', sprintId: 1, assigneeId: 4, type: 'Implementation', points: 3, criteria: [3, 4], status: 'done' },
  { key: 'SP-8', title: 'AI log on tasks', sprintId: 1, assigneeId: 1, type: 'Implementation', points: 3, criteria: [3], status: 'done' },
  { key: 'SP-9', title: 'GitHub commit and PR sync', sprintId: 1, assigneeId: 3, type: 'Implementation', points: 8, criteria: [3], status: 'in_progress' },
  { key: 'SP-10', title: 'Access control', sprintId: 1, assigneeId: 4, type: 'Implementation', points: 3, criteria: [3, 4], status: 'done' },
  { key: 'SP-16', title: 'AI log file in the repository', sprintId: 1, assigneeId: 1, type: 'Documentation', points: 1, criteria: [5], status: 'done' },
  { key: 'SP-17', title: 'Sprint tracking, SPI/CPI and D4 report', sprintId: 1, assigneeId: 3, type: 'Documentation', points: 3, criteria: [5], status: 'done' },
  { key: 'SP-18', title: 'Linked work on cards and task panel', sprintId: 1, assigneeId: 1, type: 'Implementation', points: 3, criteria: [3], status: 'done' },
  // Sprint 2 (Nov 23–Dec 7)
  { key: 'SP-11', title: 'Dashboard screen', sprintId: 2, assigneeId: 1, type: 'Design', points: 5, criteria: [2], status: 'done' },
  { key: 'SP-12', title: 'Instructor/TA read-only view', sprintId: 2, assigneeId: 4, type: 'Implementation', points: 5, criteria: [3], status: 'in_progress' },
  { key: 'SP-13', title: 'Peer check-in', sprintId: 2, assigneeId: 1, type: 'Implementation', points: 3, criteria: [2], status: 'done' },
  { key: 'SP-14', title: 'Integration and regression tests', sprintId: 2, assigneeId: 3, type: 'Testing', points: 5, criteria: [4], status: 'done' },
  { key: 'SP-15', title: 'Acceptance tests and usability session', sprintId: 2, assigneeId: 4, type: 'Testing', points: 3, criteria: [1, 4], status: 'todo' },
  { key: 'SP-19', title: 'Connect the screens to the API', sprintId: 2, assigneeId: 1, type: 'Implementation', points: 5, criteria: [3], status: 'done' },
  { key: 'SP-20', title: 'Data routes and API online', sprintId: 2, assigneeId: 2, type: 'Implementation', points: 8, criteria: [3], status: 'todo' },
  { key: 'SP-21', title: 'Load our team into the database and run the sync', sprintId: 2, assigneeId: 3, type: 'Implementation', points: 3, criteria: [3], status: 'in_progress' },
  { key: 'SP-22', title: 'Demo mode with real project data', sprintId: 2, assigneeId: 1, type: 'Implementation', points: 2, criteria: [3], status: 'done' },
  { key: 'SP-24', title: 'New sprint button', sprintId: 2, assigneeId: 1, type: 'Implementation', points: 2, criteria: [3], status: 'done' },
  { key: 'SP-25', title: 'Last GitHub sync shown on the dashboard', sprintId: 2, assigneeId: 1, type: 'Implementation', points: 1, criteria: [3], status: 'done' },
  { key: 'SP-26', title: 'Team setup: repository, checklist, keyboard and phone polish', sprintId: 2, assigneeId: 1, type: 'Design', points: 3, criteria: [2], status: 'done' },
  { key: 'SP-23', title: 'Final report, slides and demo video (D5)', sprintId: 2, assigneeId: 3, type: 'Documentation', points: 5, criteria: [5], status: 'in_progress' },
]

// Rows of AI_LOG.md that belong to a task, shortened
export const DEMO_AI_LOG = [
  { id: 1, taskKey: 'SP-2', userId: 1, tool: 'Claude', purpose: 'First draft of the sprint board', verified: true, check: 'Chrome at desktop and phone sizes; test T2 passes', createdAt: '2026-11-17' },
  { id: 2, taskKey: 'SP-2', userId: 1, tool: 'Claude', purpose: 'Logo design', verified: true, check: 'Viewed in the app, the browser tab and at small sizes', createdAt: '2026-11-17' },
  { id: 3, taskKey: 'SP-6', userId: 1, tool: 'Claude', purpose: 'Rubric tagging code and test T3', verified: true, check: 'Test T3 passes; checked the coverage bar in Chrome', createdAt: '2026-11-17' },
  { id: 4, taskKey: 'SP-8', userId: 1, tool: 'Claude', purpose: 'AI log code and test T6', verified: true, check: 'Compared the test with the T6 wording in D3; fixed the per-member count', createdAt: '2026-11-17' },
  { id: 5, taskKey: 'SP-11', userId: 1, tool: 'Claude', purpose: 'Dashboard, drill-down and test T14', verified: true, check: 'Every number opens exactly the items it counts; compared with D3 Fig. 5', createdAt: '2026-11-19' },
  { id: 6, taskKey: 'SP-5', userId: 3, tool: 'Claude', purpose: 'CI workflow, deploy settings and seed-data test', verified: true, check: 'CI run is green; the deployed site opens', createdAt: '2026-11-19' },
  { id: 7, taskKey: 'SP-14', userId: 3, tool: 'Claude', purpose: 'First end-to-end test: task, commit, measure', verified: true, check: 'CI green; expected numbers cross-checked against the seed data', createdAt: '2026-11-19' },
  { id: 8, taskKey: 'SP-17', userId: 3, tool: 'Claude', purpose: 'Project management task to cover the rubric criterion', verified: true, check: 'Rubric coverage went from 4 of 5 to 5 of 5 on the live site', createdAt: '2026-11-19' },
  { id: 9, taskKey: 'SP-3', userId: 2, tool: 'Claude', purpose: 'Connected the sign-in gate to the app', verified: true, check: 'Vitest tests pass', createdAt: '2026-11-19' },
  { id: 10, taskKey: 'SP-1', userId: 2, tool: 'GitHub Copilot', purpose: 'API info and health routes, tests and setup notes', verified: true, check: 'Server tests pass; Node syntax checks', createdAt: '2026-11-21' },
  { id: 11, taskKey: 'SP-3', userId: 2, tool: 'GitHub Copilot', purpose: 'Server-side GitHub OAuth, sessions and team invites', verified: true, check: 'Client and server tests, lint and build pass', createdAt: '2026-11-21' },
  { id: 12, taskKey: 'SP-4', userId: 4, tool: 'Claude', purpose: 'Contribution engine tests T5 and T9', verified: true, check: 'Tests pass; checked the logic for coverage', createdAt: '2026-11-21' },
  { id: 13, taskKey: 'SP-7', userId: 4, tool: 'Claude', purpose: 'Task-key linking', verified: true, check: 'Tested the behaviour; new tests pass', createdAt: '2026-11-21' },
  { id: 14, taskKey: 'SP-10', userId: 4, tool: 'Claude', purpose: 'Access rules for students and staff', verified: true, check: 'Compared with the expected rules; tests pass', createdAt: '2026-11-21' },
  { id: 15, taskKey: 'SP-9', userId: 3, tool: 'Claude', purpose: 'GitHub commit and PR sync with 38 tests', verified: true, check: 'Ran the linker on the repository\'s real commits', createdAt: '2026-11-21' },
  { id: 16, taskKey: 'SP-5', userId: 3, tool: 'Claude', purpose: 'Server tests in CI', verified: true, check: 'CI run is green on the pull request', createdAt: '2026-11-21' },
  { id: 17, taskKey: 'SP-5', userId: 3, tool: 'Claude', purpose: 'Diagnosed failing builds and deploys', verified: true, check: 'Read the CI logs; reran the changed tests', createdAt: '2026-11-22' },
  { id: 18, taskKey: 'SP-5', userId: 3, tool: 'Claude', purpose: 'Front end published to GitHub Pages', verified: true, check: 'Run logs and the Pages settings page', createdAt: '2026-11-22' },
  { id: 19, taskKey: 'SP-3', userId: 3, tool: 'Claude', purpose: 'Demo mode when no server is available', verified: true, check: 'Checked the screen on the Pages site; unit tests', createdAt: '2026-11-22' },
  { id: 20, taskKey: 'SP-17', userId: 3, tool: 'Claude', purpose: 'Status section of the D4 report', verified: true, check: 'Recounted every figure from the hours log and merged PRs', createdAt: '2026-11-22' },
  { id: 21, taskKey: 'SP-19', userId: 1, tool: 'Claude', purpose: 'Screens connected to the API, with tests', verified: true, check: 'Lint and 113 tests pass; every screen checked against a stand-in API', createdAt: '2026-12-02' },
  { id: 23, taskKey: 'SP-24', userId: 1, tool: 'Claude', purpose: 'New sprint form, date checks and tests', verified: true, check: 'Tests pass; created sprints in demo mode and for a new team against a stand-in API', createdAt: '2026-12-02' },
  { id: 24, taskKey: 'SP-25', userId: 1, tool: 'Claude', purpose: 'Last-sync line on the dashboard and its tests', verified: true, check: 'Tests pass; checked a recent and a failed sync against a stand-in API', createdAt: '2026-12-02' },
  { id: 25, taskKey: 'SP-12', userId: 1, tool: 'Claude', purpose: 'All teams page for TAs and instructors, with tests', verified: true, check: 'Tests pass; opened both demo teams as a TA and a stand-in API; nothing editable', createdAt: '2026-12-02' },
  { id: 26, taskKey: 'SP-26', userId: 1, tool: 'Claude', purpose: 'Repository field, Team settings, setup checklist, focus return', verified: true, check: 'Tests pass; keyboard-only, phone-size and empty-team checks in a browser', createdAt: '2026-12-02' },
  { id: 22, taskKey: 'SP-22', userId: 1, tool: 'Claude', purpose: 'Repository snapshot script and demo data', verified: true, check: 'Counts compared with git log; dashboard checked in a browser on Dec 7', createdAt: '2026-12-02' },
]
