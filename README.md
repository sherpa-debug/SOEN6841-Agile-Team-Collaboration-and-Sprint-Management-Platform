# SprintProof

**Agile Team Collaboration & Sprint Management Platform** · SOEN 6841, Fall 2026

Student teams plan their sprints on a board, and SprintProof shows each member's contribution with
evidence: tasks, GitHub commits and pull requests linked by task key, rubric coverage, AI use and peer
check-ins. Every number opens the items behind it, and TAs get a read-only view. It shows evidence for
human judgement, never one score.

**Live app:** https://sherpa-debug.github.io/SOEN6841-Agile-Team-Collaboration-and-Sprint-Management-Platform/
(demo mode, see [Try it](#try-it-in-one-minute-demo-mode))

## Try it in one minute (demo mode)

When no API server is reachable (for example on the live GitHub Pages site), the app runs in **demo
mode**: it shows our own project, with each task's real status, a snapshot of this repository's commits
and pull requests, and the AI uses from [`AI_LOG.md`](AI_LOG.md). Changes to SprintProof Team stay in your browser; Team Alpha is a fixed sample team that resets on reload.

1. Click **Sign in with GitHub** (no real sign-in in demo mode).
2. Enter a code:

| Code | Opens |
|---|---|
| `SPRINT1` | SprintProof Team, as a student (can edit) |
| `ALPHA24` | Team Alpha, as a student (can edit) |
| `TA6841` | The All teams page, as a TA (read-only, FR7) |
| `PROF6841` | The All teams page, as an instructor (read-only, FR7) |

3. Try the **Board** (open a task, move it, tag rubric criteria, log AI use, create a sprint, link the
   repository in Team settings), the
   **Dashboard** (click any number) and the **Check-in**.

## Features and requirements

| ID | Requirement (from D3) | Priority | Where in the app | Test |
|---:|---|---|---|---|
| FR1 | Sign in with GitHub and join a team with an invite code | Must | Sign-in screen, team invites (`server/src/routes/auth.js`) | server auth tests |
| FR2 | Create, assign, estimate and move tasks on a sprint board; each task gets a key such as SP-12 | Must | Board, task panel, New task, New sprint | T2 |
| | Team setup: link the GitHub repository, then a "Set up your team" checklist (NFR1) | | Create team, Team settings (gear icon), checklist on a new team's board | setup tests |
| FR3 | Tag tasks with the course's rubric criteria, entered once at setup | Must | Rubric coverage bar, Edit rubric, task panel | T3 |
| FR4 | Link commits and PRs to tasks by the key in the branch, message or title; list the rest as unlinked work | Must | GitHub sync (`server/src/sync/`), Linked work, Unlinked work | T4, T13 |
| FR5 | Show each member's measures per sprint side by side, never as one score | Must | Dashboard | T5 |
| FR6 | Log AI use on a task: tool, purpose, and how it was checked | Must | AI log in the task panel | T6 |
| FR7 | Read-only view of every team for instructors and TAs | Should | All teams page, then any team's board and dashboard, read-only (`client/src/lib/access.js`; on the server `GET /api/teams` and `server/src/auth/access.js`) | T7 |
| FR8 | Each member rates each teammate once per sprint, with a comment | Should | Check-in | T8 |
| FR9 | Flag a member's late-work share (last 20% of the sprint) | Could | Dashboard, "late burst" | T9 |

| ID | Quality | Target | Test |
|---:|---|---|---|
| NFR1 | Setup time | A team creates its team, links its repository and invites members in 10 minutes or less | SP-15 usability session |
| NFR2 | Timeliness | A pushed commit appears, linked, within 15 minutes (sync every 10 minutes); the dashboard loads in 3 seconds or less with 500 commits | T11 |
| NFR3 | Access control | The API checks the role on every request; students reach only their own team; TAs and instructors are read-only; GitHub tokens never reach the browser | T7, T12 |
| NFR4 | Reliability | After downtime, the sync catches up with no missing or duplicate commits | T13 |
| NFR5 | Explainability | Every dashboard number opens the tasks, commits and check-ins behind it, and the counts match | T14 |

## Architecture

```mermaid
flowchart LR
  B["Browser: React app (client/)"] -- "REST, signed session cookie" --> A["Express API (server/)"]
  A --> D[("PostgreSQL")]
  A -- "OAuth sign-in" --> G["GitHub"]
  S["GitHub sync, every 10 min (server/src/sync/)"] -- "commits and PRs" --> G
  S --> D
  B -. "no API reachable: demo mode" .-> L[("Browser storage and repository snapshot")]
```

1. **Students add their work** in the web app: tasks, rubric tags, AI use and peer check-ins.
2. **The sync job collects work from GitHub** every 10 minutes and catches up after downtime.
3. **Each commit is linked to its task** by a key such as `SP-12` in the branch, message or title;
   the rest goes to "unlinked work".
4. **The dashboard counts** each member's measures for the sprint from the saved data, with the same
   rules as `client/src/lib/contribution.js`.
5. **Instructors and TAs check the evidence** in the same screens, read-only.

After a real sign-in, every screen loads the team from the API and sends each change to it
(`client/src/lib/teamApi.js`); the routes are listed in [`docs/data-api.md`](docs/data-api.md).

### Repository layout

| Path | Contents |
|---|---|
| `client/` | React + Vite front end: screens in `src/components/`, logic and tests in `src/lib/`, demo data in `src/data/` |
| `server/` | Express API, PostgreSQL schema (`db/`), GitHub sync (`src/sync/`), tests (`test/`) |
| `docs/data-api.md` | The data routes the screens call, and the database changes they need |
| `AI_LOG.md` | Every use of AI in the project: what it did, how we checked it, what we changed |
| `.github/workflows/` | CI, GitHub Pages and Netlify deploys |

## Run it locally

You need Node.js 20 or later, npm 10 or later and Git.

```bash
git clone https://github.com/sherpa-debug/SOEN6841-Agile-Team-Collaboration-and-Sprint-Management-Platform.git
cd SOEN6841-Agile-Team-Collaboration-and-Sprint-Management-Platform
```

### Front end only (demo mode)

```bash
cd client
npm ci
npm run dev
```

Open http://localhost:5173 and follow [Try it](#try-it-in-one-minute-demo-mode).

### Full app (GitHub sign-in, database, sync)

1. Create a PostgreSQL database and its tables, from the repository root:
   ```bash
   psql -d sprintproof -f server/db/schema.sql
   psql -d sprintproof -f server/db/sync_state.sql
   ```
   Or skip those two commands: `cd server && npm run seed` creates any missing tables first, then loads our
   own team (members, sprints, rubric, tasks, AI log, repository linked). It can be run again safely; see
   `server/scripts/seed.js` for the options.
2. Create a [GitHub OAuth App](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app)
   with the callback URL `http://localhost:5173/api/auth/callback`.
3. In `server/`, copy `.env.example` to `.env` and fill it in:

   | Setting | Purpose |
   |---|---|
   | `DATABASE_URL` | PostgreSQL connection |
   | `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET` | The GitHub OAuth App |
   | `SESSION_SECRET` | At least 32 random characters, to sign the session cookie |
   | `APP_ORIGIN`, `CLIENT_ORIGIN` | `http://localhost:5173` |
   | `GITHUB_TOKEN` | Optional: turns on the GitHub sync |

   Secrets stay on the server: never put them in a `VITE_` variable.
4. Start the API, then the front end, in two terminals:
   ```bash
   cd server && npm ci && npm run dev
   cd client && npm ci && npm run dev
   ```
   Vite forwards `/api` to the API on port 3000. More details: [`server/README.md`](server/README.md).

### Commands

| Folder | Command | Purpose |
|---|---|---|
| `client/` | `npm run dev` | Start the front end |
| `client/` | `npm test` | Run the Vitest tests |
| `client/` | `npm run lint` | Run ESLint |
| `client/` | `npm run build` | Production build in `client/dist` |
| `client/` | `npm run snapshot` | Refresh demo mode's snapshot of the repository's commits and PRs (run `git pull` first) |
| `server/` | `npm run dev` | Start the API, restarting on changes |
| `server/` | `npm test` | Run the API tests (Node's test runner) |

## Tests, CI and deployment

- **Tests:** the front end has 140 automated checks (Vitest) and the server 46 (Node's test runner), covering the D3 tests listed above.
- **CI** (`.github/workflows/ci.yml`): every push and pull request runs lint, the front-end tests and
  build, and the server tests. A red check means do not merge.
- **GitHub sync** (`.github/workflows/sync.yml`): every 15 minutes, `npm run sync` pulls each linked team's
  commits and pull requests into the database (NFR2). The only secret it needs is `DATABASE_URL`; until it
  is set, the job only prints a notice.
- **GitHub Pages** (`.github/workflows/pages.yml`): every push to `main` publishes the front end to the
  live link above. With no API behind it, it runs in demo mode.
- **Netlify** (`.github/workflows/deploy.yml`, `netlify.toml`): deploys the front end and the API as a
  Netlify Function. It needs the `NETLIFY_AUTH_TOKEN` and `NETLIFY_SITE_ID` repository secrets, and the
  server settings above in Netlify's environment. **Paused since Nov 22:** Netlify stopped production
  deploys after our free credits ran out, so the live link is the GitHub Pages deploy above, running in
  demo mode. The API is built and tested but not hosted.

## How we work

- **Task keys:** every branch, commit and pull request names its task, such as `SP-12 add chart`, so
  the work links to the task (FR4). Work without a key shows up as "unlinked work".
- **Branches and pull requests:** keep `main` stable. Work on your own branch, push it, open a pull
  request, wait for the green CI check and a teammate's review, then merge.
  ```bash
  git checkout main
  git pull origin main
  git checkout -b SP-12-short-description
  ```
- **AI use:** every use of AI gets a row in [`AI_LOG.md`](AI_LOG.md) on the same day: what it did,
  how we checked it, and what we changed or decided.

## Team

| Member | Role |
|---|---|
| Moncef (M1) | Design lead and Product Owner: front-end screens |
| Ming (M2) | Back end and GitHub lead: API, database, sign-in |
| Anusha (M3) | Scrum Master: CI and deployment, sync, tracking |
| Tanzir (M4) | Analyst, risk and budget lead: contribution engine, access rules, testing |
