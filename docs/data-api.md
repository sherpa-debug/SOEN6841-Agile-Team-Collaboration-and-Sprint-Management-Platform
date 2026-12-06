# Data API for the screens (Sprint 2)

The board, dashboard, AI log, rubric and check-in screens call these routes after a real GitHub sign-in
(`client/src/lib/teamApi.js`). In demo mode (no API) they keep using the browser's sample data, as before.

Every route:

- needs the signed-in session cookie (401 `{ "error": "..." }` without one);
- works on the session's team only. A TA or instructor reads one team with `?team=<id>` and gets 403 on
  every write (NFR3, T7, T12: the same rules as `client/src/lib/access.js`);
- answers errors as `{ "error": "A sentence the screen can show." }`.

Ids may be numbers or strings (BIGINT): the client turns them into numbers. Send days as `"YYYY-MM-DD"`.

## 1. Load a team: `GET /api/team-data` (staff: `GET /api/team-data?team=3`)

```json
{
  "team": { "id": 3, "name": "SprintProof Team", "repo": "sherpa-debug/SOEN6841-Agile-Team-Collaboration-and-Sprint-Management-Platform" },
  "currentUserId": 11,
  "members": [{ "id": 11, "name": "Moncef", "login": "moncef-bhfn", "avatarUrl": null }],
  "sprints": [{ "id": 7, "number": 1, "start": "2026-11-09", "end": "2026-11-22" }],
  "criteria": [{ "id": 1, "name": "Design" }],
  "tasks": [{ "key": "SP-2", "title": "Sprint board", "sprintId": 7, "assigneeId": 11,
              "type": "Design", "points": 8, "status": "done", "criteria": [1] }],
  "aiLog": [{ "id": 5, "taskKey": "SP-2", "userId": 11, "tool": "Claude", "purpose": "Board draft",
              "verified": true, "check": "T2 passes", "createdAt": "2026-11-17" }],
  "checkins": [{ "id": 9, "sprintId": 7, "raterId": 11, "rateeId": 12, "rating": 4,
                 "comment": "Set up the repo", "status": "submitted", "updatedAt": "2026-11-21T15:00:00Z" }],
  "commits": [{ "sha": "3f1c2a90...", "authorId": 12, "message": "SP-1 add README", "taskKey": "SP-1",
                "date": "2026-11-18T14:10:00Z" }],
  "pullRequests": [{ "number": 5, "authorId": 12, "title": "SP-1 Repository setup", "branch": "SP-1-schema",
                     "taskKey": "SP-1", "date": "2026-11-19T11:30:00Z" }],
  "sync": { "lastSyncAt": "2026-12-07T13:56:00Z", "status": "ok", "lastError": null }
}
```

| Field | From the database |
|---|---|
| `currentUserId` | `app_user.id` of the signed-in user (`null` for staff) |
| `members` | `team_member` joined with `app_user` |
| `criteria` | `rubric_criterion` of the team's course; `tasks[].criteria` from `task_criterion` |
| `aiLog` | `ai_usage`; `taskKey` from `task.key`, `check` = `verification_check`, `createdAt` = `created_at` |
| `checkins` | `peer_checkin` of the team's sprints |
| `sync` | the team's `sync_state` row: `last_sync_at`, `status` (`never`, `ok`, `error`), `last_error`. The dashboard shows "synced 4 min ago", or a warning when the sync failed or is late |
| `commits`, `pullRequests` | rows written by the sync (SP-9); `taskKey` = `task.key` of their `task_id`; `date` = `committed_at` / `merged_at` |

## 2. All teams (TAs and instructors): `GET /api/teams`

```json
{ "teams": [{ "id": 3, "name": "SprintProof Team", "repo": "owner/name", "memberCount": 4 },
            { "id": 4, "name": "Team Nova", "repo": null, "memberCount": 3 }] }
```

Every team, sorted by name (the schema has one course and does not link staff to a course yet); 401
without a session, 403 for students. Route: `server/src/routes/teams.js`. The role checks every route
uses are in `server/src/auth/access.js` (`requireSession`, `requireStaff`, `checkTeamAccess`), with the
same rules as `client/src/lib/access.js`; a student's team always comes from the database, not the cookie. The All teams page then loads each team with
`GET /api/team-data?team=<id>` and shows its current sprint (`client/src/components/TeamsOverview.jsx`).

## 3. Changes

| Route | Body | Answer |
|---|---|---|
| `POST /api/teams` (exists) | add an optional `repo`: `{ name, repo }` | as today; saves `team.repo` |
| `PATCH /api/teams/current` | `{ repo }` as `"owner/name"` (the client already cleans pasted links) | `{ team: { id, name, repo } }`. Students of the team only; 400 if it is not `owner/name`. The sync reads teams that have a `repo` |
| `POST /api/sprints` | `{ start, end }` as `"YYYY-MM-DD"` | 201 `{ sprint }`, numbered one more than the team's last sprint. 400 if the dates overlap another sprint of the team or end before they start |
| `POST /api/tasks` | `{ title, type, points, assigneeId, sprintId, status, criteria }` (no key) | 201 `{ task }`, with the next free key `SP-n` of the team |
| `PATCH /api/tasks/:key` | only the changed fields, e.g. `{ "status": "done" }` or `{ "criteria": [1, 3] }` | `{ task }` |
| `PUT /api/criteria` | `{ criteria: [{ id, name }] }`, the whole list | `{ criteria }`. An id the course already has is renamed; any other id is new; course criteria left out are deleted (their task tags go with them) |
| `POST /api/ai-log` | `{ taskKey, userId, tool, purpose, verified, check }` | 201 `{ entry }` (the server sets `id` and `createdAt`) |
| `DELETE /api/ai-log/:id` | | `{ "ok": true }` |
| `PUT /api/checkins` | `{ sprintId, submit, entries: [{ rateeId, rating, comment }] }` from the signed-in member | `{ checkins }`: all of the team's check-ins. Replaces this member's rows for the sprint; refuses self-ratings and a closed sprint |

`task` and `entry` have the same shape as in `GET /api/team-data`.

## 4. Database changes this needs

1. `task.sprint_id` must allow `NULL`: the board has a Backlog (tasks with no sprint).
2. `pull_request` needs `title` and `branch` columns (the sync already reads both from GitHub), so the
   task panel can show the PR title.
3. Sprints in the database must cover the demo day: a check-in closes after its sprint's end date.
   Sprint 2 now ends on Dec 7 with the sprint review (the D5 demo), as in `client/src/data/sampleData.js`.
