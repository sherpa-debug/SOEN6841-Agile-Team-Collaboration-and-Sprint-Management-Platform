import { useCallback, useEffect, useState } from 'react'
import './App.css'
import TopBar from './components/TopBar.jsx'
import Board from './components/Board.jsx'
import RubricCoverage from './components/RubricCoverage.jsx'
import TaskPanel from './components/TaskPanel.jsx'
import NewTaskDialog from './components/NewTaskDialog.jsx'
import NewSprintDialog from './components/NewSprintDialog.jsx'
import TeamsOverview from './components/TeamsOverview.jsx'
import TeamSettingsDialog from './components/TeamSettingsDialog.jsx'
import GettingStarted from './components/GettingStarted.jsx'
import RubricDialog from './components/RubricDialog.jsx'
import Dashboard from './components/Dashboard.jsx'
import AuthGate from './components/AuthGate.jsx'
import TeamInviteDialog from './components/TeamInviteDialog.jsx'
import CheckIn from './components/CheckIn.jsx'
import DrillDown from './components/DrillDown.jsx'
import { DEMO_TEAMS, SAVED_DEMO_TEAM, demoTeamData, demoTeamName, demoTeamRepo } from './data/demoTeams.js'
import { linkWork } from './lib/contribution.js'
import { unlinkedInSprint, workCountsByTask, workForTask } from './lib/linkedWork.js'
import { createTask, nextKey, saveTasks, updateTask } from './lib/tasks.js'
import { createSprint, saveSprints } from './lib/sprints.js'
import { setupSteps } from './lib/setup.js'
import { apiRequest } from './lib/api.js'
import { ALL_TEAMS, authorize } from './lib/access.js'
import { DEMO_SESSION } from './lib/auth.js'
import {
  cleanCriteria,
  removeMissingCriteria,
  rubricCoverage,
  saveCriteria,
  toggleCriterion,
} from './lib/rubric.js'
import { addAiEntry, aiCount, aiCountByTask, entriesForTask, removeAiEntry, saveAiLog } from './lib/aiLog.js'
import { saveCheckinForm, saveCheckins, teammatesOf } from './lib/checkin.js'
import {
  addAiEntryOnServer,
  createSprintOnServer,
  createTaskOnServer,
  currentSprintId,
  fetchTeamData,
  removeAiEntryOnServer,
  saveCheckinsOnServer,
  saveCriteriaOnServer,
  saveTeamRepoOnServer,
  updateTaskOnServer,
} from './lib/teamApi.js'
import { DEMO_TEAM, TeamContext } from './teamContext.js'

const BACKLOG = 'backlog'

// Which page to show, from the address: #board, #dashboard or #checkin
const VIEWS = ['board', 'dashboard', 'checkin']
function viewFromHash() {
  const view = window.location.hash.replace('#', '')
  return VIEWS.includes(view) ? view : 'board'
}

// A TA or instructor opens one team with ?team=<id> in the address ("Open team" on All teams)
function teamFromAddress() {
  return new URLSearchParams(window.location.search).get('team')
}

// Change ?team= in the address without reloading the page (the browser's back button still works)
function setTeamInAddress(teamId) {
  const url = new URL(window.location.href)
  if (teamId == null) url.searchParams.delete('team')
  else url.searchParams.set('team', teamId)
  url.hash = teamId == null ? '' : 'board'
  window.history.pushState(null, '', url)
}

// "2026-11-09" -> "Nov 9"
function formatDay(isoDate) {
  return new Date(`${isoDate}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export default function App() {
  const [session, setSession] = useState(null)
  const [sessionLoaded, setSessionLoaded] = useState(false)
  const [apiAvailable, setApiAvailable] = useState(true)
  const [authError, setAuthError] = useState(() => (
    new URLSearchParams(window.location.search).has('authError')
      ? 'GitHub sign-in was cancelled or could not be completed.'
      : ''
  ))
  const [isInviteOpen, setIsInviteOpen] = useState(false)
  // Demo mode starts on our own project, as saved in this browser
  const [firstDemo] = useState(() => demoTeamData(SAVED_DEMO_TEAM))
  const [demoTeamId, setDemoTeamId] = useState(SAVED_DEMO_TEAM) // which demo team is on screen
  const [tasks, setTasks] = useState(firstDemo.tasks)
  const [criteria, setCriteria] = useState(firstDemo.criteria)
  const [aiLog, setAiLog] = useState(firstDemo.aiLog)
  const [checkins, setCheckins] = useState(firstDemo.checkins)
  const [demoSprints, setDemoSprints] = useState(firstDemo.sprints) // demo mode only
  const [demoWork, setDemoWork] = useState({ commits: firstDemo.commits, pullRequests: firstDemo.pullRequests })
  const [viewedTeamId, setViewedTeamId] = useState(teamFromAddress) // TA or instructor: the team opened
  const [demoRepo, setDemoRepo] = useState(() => demoTeamRepo(SAVED_DEMO_TEAM)) // demo mode only
  const [isTeamSettingsOpen, setIsTeamSettingsOpen] = useState(false) // "Team settings" window open?
  const [hideSetup, setHideSetup] = useState(false) // "Set up your team" hidden for this visit
  // A real sign-in loads the team from the API: its members, sprints and synced commits and PRs
  const [serverTeam, setServerTeam] = useState(null) // { members, sprints, currentUserId }
  const [serverWork, setServerWork] = useState({ commits: [], pullRequests: [], sync: null })
  const [loaded, setLoaded] = useState({ key: null, error: '' }) // which load finished, and how
  const [reloads, setReloads] = useState(0) // "Try again" after a failed load
  const [notice, setNotice] = useState('') // a change the server refused or could not save
  const [sprintId, setSprintId] = useState(() => currentSprintId(firstDemo.sprints)) // a sprint id, or 'backlog'
  const [openKey, setOpenKey] = useState(null) // task shown in the side panel
  const [isCreating, setIsCreating] = useState(false) // "New task" dialog open?
  const [isCreatingSprint, setIsCreatingSprint] = useState(false) // "New sprint" dialog open?
  const [isEditingRubric, setIsEditingRubric] = useState(false) // "Edit rubric" dialog open?
  const [showUnlinked, setShowUnlinked] = useState(false) // "Unlinked work" list open?
  const [view, setView] = useState(viewFromHash) // 'board', 'dashboard' or 'checkin'

  useEffect(() => {
    let active = true
    apiRequest('/api/auth/session')
      .then(({ session: currentSession }) => {
        if (active) setSession(currentSession)
      })
      .catch((error) => {
        if (!active) return
        if (error.code === 'NO_API') setApiAvailable(false)
        else setAuthError(error.message)
      })
      .finally(() => {
        if (active) setSessionLoaded(true)
      })
    return () => {
      active = false
    }
  }, [])

  // Put one demo team's data on the screens (demo mode only)
  const showDemoTeam = useCallback((id) => {
    const data = demoTeamData(id)
    setDemoTeamId(id)
    setTasks(data.tasks)
    setCriteria(data.criteria)
    setAiLog(data.aiLog)
    setCheckins(data.checkins)
    setDemoSprints(data.sprints)
    setDemoWork({ commits: data.commits, pullRequests: data.pullRequests })
    setDemoRepo(demoTeamRepo(id))
    setSprintId(currentSprintId(data.sprints) ?? BACKLOG)
    setOpenKey(null)
  }, [])

  const demoMode = Boolean(session?.demo)

  // The browser's back and forward buttons move between All teams and a team.
  // Only staff open a team from the address: a student who follows a link with ?team=<other team>
  // stays on their own team (T12; found in the SP-15 acceptance run).
  const staffSession = session?.team?.id === ALL_TEAMS
  useEffect(() => {
    const handleBack = () => {
      const id = staffSession ? teamFromAddress() : null
      setViewedTeamId(id)
      setView(viewFromHash())
      setOpenKey(null)
      if (demoMode && id) showDemoTeam(id)
    }
    window.addEventListener('popstate', handleBack)
    return () => window.removeEventListener('popstate', handleBack)
  }, [demoMode, showDemoTeam, staffSession])

  // Follow the Board / Dashboard / Check-in links (and the browser's back button)
  useEffect(() => {
    const handleHash = () => {
      setView(viewFromHash())
      setOpenKey(null)
    }
    window.addEventListener('hashchange', handleHash)
    return () => window.removeEventListener('hashchange', handleHash)
  }, [])

  // Real sign-in (not demo) with a team: the data lives on the server, not in this browser
  const live = Boolean(session && !session.demo && session.team)
  // TAs and instructors reach every team: first the All teams page, then the team they open
  const staff = session?.team?.id === ALL_TEAMS
  const onAllTeams = staff && viewedTeamId == null
  const loadKey = live && !onAllTeams ? `${session.team.id}:${viewedTeamId ?? ''}:${reloads}` : null

  useEffect(() => {
    if (!loadKey) return undefined
    let active = true
    fetchTeamData(staff ? viewedTeamId : undefined)
      .then((data) => {
        if (!active) return
        setTasks(data.tasks)
        setCriteria(data.criteria)
        setAiLog(data.aiLog)
        setCheckins(data.checkins)
        setServerWork({ commits: data.commits, pullRequests: data.pullRequests, sync: data.sync })
        setServerTeam({
          name: data.team?.name,
          repo: data.team?.repo ?? null,
          members: data.members,
          sprints: data.sprints,
          currentUserId: data.currentUserId,
        })
        setSprintId(currentSprintId(data.sprints) ?? BACKLOG)
        setLoaded({ key: loadKey, error: '' })
      })
      .catch((error) => {
        if (active) setLoaded({ key: loadKey, error: error.message })
      })
    return () => {
      active = false
    }
  }, [loadKey]) // eslint-disable-line react-hooks/exhaustive-deps -- loadKey already holds the team id

  // Demo mode saves every change to our own project in the browser (T2: a task keeps its key and
  // status after a reload); Team Alpha resets on reload. With a real sign-in the server saves them.
  const saveDemo = !live && demoTeamId === SAVED_DEMO_TEAM

  useEffect(() => {
    if (saveDemo) saveTasks(tasks)
  }, [tasks, saveDemo])

  useEffect(() => {
    if (saveDemo) saveCriteria(criteria)
  }, [criteria, saveDemo])

  useEffect(() => {
    if (saveDemo) saveAiLog(aiLog)
  }, [aiLog, saveDemo])

  useEffect(() => {
    if (saveDemo) saveCheckins(checkins)
  }, [checkins, saveDemo])

  const team = live && serverTeam ? serverTeam : { ...DEMO_TEAM, sprints: demoSprints }
  // The team on screen: a TA sees the team they opened, a student their own
  const teamName = staff ? (live ? serverTeam?.name : demoTeamName(demoTeamId)) : session?.team?.name
  // The GitHub repository the sync reads (FR4); set when the team is created or in Team settings
  const teamRepo = live ? (serverTeam?.repo ?? null) : demoRepo
  // Where the dashboard's commits and PRs come from
  const workSource = live ? 'live' : (DEMO_TEAMS.find((t) => t.id === demoTeamId)?.work ?? 'snapshot')
  const loading = live && loaded.key !== loadKey
  const loadError = live && loaded.key === loadKey ? loaded.error : ''

  // Show what went wrong, and put the screen back the way it was before the change
  function failed(undo) {
    return (error) => {
      undo()
      setNotice(`Not saved: ${error.message}`)
    }
  }

  // Role check (NFR3, T7, T12). Staff are read-only; a student reaches only their own team.
  // This decides what the screen shows; the API must repeat the same check on every request.
  const can = (action) => authorize(session, { action, teamId: session?.team?.id }).ok
  const readOnly = !can('update')

  const sprint = team.sprints.find((s) => s.id === sprintId)
  const visibleTasks = tasks.filter((t) => (sprintId === BACKLOG ? t.sprintId == null : t.sprintId === sprintId))
  const totalPoints = visibleTasks.reduce((sum, t) => sum + t.points, 0)
  const donePoints = visibleTasks.filter((t) => t.status === 'done').reduce((sum, t) => sum + t.points, 0)
  const openTask = tasks.find((t) => t.key === openKey)
  const coverage = rubricCoverage(tasks, criteria) // T3: which criteria have tasks
  const sprintAiCount = aiCount(aiLog, visibleTasks.map((t) => t.key)) // T6: the count
  const work = live
    ? linkWork(serverWork.commits, serverWork.pullRequests, tasks) // synced from GitHub (SP-9)
    : linkWork(demoWork.commits, demoWork.pullRequests, tasks) // demo mode: repository snapshot or sample
  const unlinked = sprint ? unlinkedInSprint(work, sprint) : [] // FR4: work with no task key

  // "Set up your team" on a new team's board (NFR1): shown until every step is done
  const setup = setupSteps({ repo: teamRepo, criteria, sprints: team.sprints, members: team.members, tasks })
  const setupLeft = !readOnly && !hideSetup && setup.some((step) => !step.done)
  const setupAction = (id) => {
    if (id === 'repo') return () => setIsTeamSettingsOpen(true)
    if (id === 'rubric') return () => setIsEditingRubric(true)
    if (id === 'sprint') return () => setIsCreatingSprint(true)
    if (id === 'task') return () => setIsCreating(true)
    if (id === 'invite' && !session?.demo) return () => setIsInviteOpen(true)
    return null
  }

  // Every change shows on screen at once. With a real sign-in it is then sent to the server:
  // the server's answer replaces it, and if the server refuses, the screen goes back.

  function handleCreate(fields) {
    if (!can('create')) return
    const before = tasks
    const created = createTask(tasks, { ...fields, sprintId: sprintId === BACKLOG ? null : sprintId })
    const draft = created.at(-1)
    setTasks(created)
    setIsCreating(false)
    if (!live) return
    const { key: draftKey, ...newTask } = draft // the server gives the key
    createTaskOnServer(newTask)
      .then((task) => setTasks((current) => current.map((t) => (t.key === draftKey ? task : t))))
      .catch(failed(() => setTasks(before)))
  }

  // Team settings: link the GitHub repository. Returns a promise, so the window can show a failure.
  async function handleSaveRepo(repo) {
    if (!can('update')) return
    if (!live) {
      setDemoRepo(repo)
      return
    }
    const team = await saveTeamRepoOnServer(repo)
    setServerTeam((current) => ({ ...current, repo: team.repo }))
  }

  function handleCreateSprint(fields) {
    if (!can('create')) return
    const next = createSprint(team.sprints, fields)
    if (next === team.sprints) return // dates not valid: the form shows why
    const draft = next.at(-1)
    const beforeSprintId = sprintId
    setIsCreatingSprint(false)
    setSprintId(draft.id)
    setOpenKey(null)
    if (!live) {
      setDemoSprints(next)
      if (saveDemo) saveSprints(next) // saved only once a sprint is added, so the built-in sprints can still change
      return
    }
    const setSprints = (change) => setServerTeam((current) => ({ ...current, sprints: change(current.sprints) }))
    setSprints(() => next)
    createSprintOnServer(fields)
      .then((sprint) => {
        setSprints((current) => current.map((s) => (s.id === draft.id ? sprint : s)))
        setSprintId((current) => (current === draft.id ? sprint.id : current))
      })
      .catch(
        failed(() => {
          setSprints((current) => current.filter((s) => s.id !== draft.id))
          setSprintId(beforeSprintId)
        }),
      )
  }

  function sendTaskChanges(key, changes, before) {
    if (!live) return
    updateTaskOnServer(key, changes)
      .then((task) => setTasks((current) => current.map((t) => (t.key === key ? task : t))))
      .catch(failed(() => setTasks(before)))
  }

  function handleUpdate(key, changes) {
    if (!can('update')) return
    const before = tasks
    setTasks(updateTask(tasks, key, changes))
    sendTaskChanges(key, changes, before)
  }

  function handleToggleCriterion(key, criterionId) {
    if (!can('update')) return
    const before = tasks
    const next = toggleCriterion(tasks, key, criterionId)
    setTasks(next)
    sendTaskChanges(key, { criteria: next.find((t) => t.key === key).criteria }, before)
  }

  function handleAddAi(taskKey, fields) {
    if (!can('create')) return
    const before = aiLog
    const next = addAiEntry(aiLog, { ...fields, taskKey })
    if (next === aiLog) return // missing tool or purpose: nothing added
    const draft = next.at(-1)
    setAiLog(next)
    if (!live) return
    // The server gives the id and the date
    const { taskKey: key, userId, tool, purpose, verified, check } = draft
    addAiEntryOnServer({ taskKey: key, userId, tool, purpose, verified, check })
      .then((entry) => setAiLog((current) => current.map((e) => (e.id === draft.id ? entry : e))))
      .catch(failed(() => setAiLog(before)))
  }

  function handleRemoveAi(id) {
    if (!can('delete')) return
    const before = aiLog
    setAiLog(removeAiEntry(aiLog, id))
    if (!live) return
    removeAiEntryOnServer(id).catch(failed(() => setAiLog(before)))
  }

  function handleSaveCheckin(entries, submit) {
    if (!can('create')) return { forbidden: 'TAs and instructors have read-only access.' }
    const before = checkins
    const raterId = team.currentUserId
    const result = saveCheckinForm(checkins, {
      sprintId: sprint.id,
      raterId,
      teammates: teammatesOf(team.members, raterId),
      entries,
      submit,
    })
    if (Object.keys(result.errors).length > 0) return result.errors
    setCheckins(result.checkins)
    if (live) {
      const mine = result.checkins
        .filter((c) => c.sprintId === sprint.id && c.raterId === raterId)
        .map(({ rateeId, rating, comment }) => ({ rateeId, rating, comment }))
      saveCheckinsOnServer({ sprintId: sprint.id, entries: mine, submit })
        .then(setCheckins)
        .catch(failed(() => setCheckins(before)))
    }
    return result.errors
  }

  function handleSaveRubric(list) {
    if (!can('update')) return
    const before = { criteria, tasks }
    const cleaned = cleanCriteria(list)
    setCriteria(cleaned)
    setTasks(removeMissingCriteria(tasks, cleaned))
    setIsEditingRubric(false)
    if (!live) return
    saveCriteriaOnServer(cleaned)
      .then(setCriteria)
      .catch(
        failed(() => {
          setCriteria(before.criteria)
          setTasks(before.tasks)
        }),
      )
  }

  function handleSprintChange(id) {
    setSprintId(id)
    setOpenKey(null)
  }

  function handleSessionChange(nextSession) {
    setSession(nextSession)
    setAuthError('')
    // A team opened by a TA (?team=<id>) belongs to that TA's visit: drop it when they sign out or
    // when a student signs in, so the student never starts on another team (T12)
    if (nextSession?.team?.id !== ALL_TEAMS) {
      setViewedTeamId(null)
      if (teamFromAddress() != null) {
        const url = new URL(window.location.href)
        url.searchParams.delete('team')
        window.history.replaceState(null, '', url)
      }
    }
    // Joining a demo team (ALPHA24 or SPRINT1) shows that team's data
    const joined = nextSession?.demo ? nextSession.team?.id : null
    if (joined && joined !== ALL_TEAMS && joined !== demoTeamId) showDemoTeam(joined)
  }

  // TA or instructor: open one team from All teams, read-only, and come back
  function openTeam(id) {
    setTeamInAddress(id)
    setViewedTeamId(String(id))
    setView('board')
    setOpenKey(null)
    if (!live) showDemoTeam(id)
  }

  function showAllTeams() {
    setTeamInAddress(null)
    setViewedTeamId(null)
    setOpenKey(null)
  }

  // Leaving a real sign-in puts this browser's demo data back on the screens
  function backToDemoData() {
    showDemoTeam(SAVED_DEMO_TEAM)
    setServerTeam(null)
    setNotice('')
  }

  async function handleSignOut() {
    if (session?.demo) {
      handleSessionChange(null)
      return
    }
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' })
      backToDemoData()
      handleSessionChange(null)
    } catch (error) {
      setAuthError(error.message)
    }
  }

  if (!sessionLoaded) {
    return <main className="auth-page" aria-busy="true"><div className="auth-card">Loading your session…</div></main>
  }

  if (!session || !session.team) {
    return <AuthGate
        session={session}
        onSessionChange={handleSessionChange}
        initialError={authError}
        onDemo={apiAvailable ? undefined : () => handleSessionChange(DEMO_SESSION)}
      />
  }

  if (onAllTeams) {
    return (
      <TeamContext.Provider value={team}>
        <TopBar overview session={session} readOnly={readOnly} role={session.role} onSignOut={handleSignOut} />
        <TeamsOverview live={live} onOpen={openTeam} />
      </TeamContext.Provider>
    )
  }

  if (loading) {
    return <main className="auth-page" aria-busy="true"><div className="auth-card">Loading {staff ? 'the team' : session.team.name}…</div></main>
  }

  if (loadError) {
    return (
      <main className="auth-page">
        <section className="auth-card" aria-labelledby="load-error-title">
          <h1 id="load-error-title">Could not load your team</h1>
          <p className="auth-error" role="alert">{loadError}</p>
          <button type="button" className="primary-button" onClick={() => setReloads((n) => n + 1)}>
            Try again
          </button>
          <button type="button" className="link-button auth-signout" onClick={handleSignOut}>
            Sign out
          </button>
        </section>
      </main>
    )
  }

  return (
    <TeamContext.Provider value={team}>
      <TopBar
        view={view}
        sprintId={sprintId}
        session={session}
        readOnly={readOnly}
        role={session.role}
        onSprintChange={handleSprintChange}
        onSignOut={handleSignOut}
        onInvite={session.demo ? undefined : () => setIsInviteOpen(true)}
        teamName={teamName}
        onAllTeams={staff ? showAllTeams : undefined}
        onSettings={() => setIsTeamSettingsOpen(true)}
      />

      {notice && (
        <div className="app-notice" role="alert">
          <span>{notice}</span>
          <button type="button" className="link-button" onClick={() => setNotice('')}>
            Dismiss
          </button>
        </div>
      )}

      {view === 'dashboard' ? (
        <main className="page">
          <Dashboard
            sprint={sprint}
            tasks={tasks}
            work={work}
            aiLog={aiLog}
            criteria={criteria}
            checkins={checkins}
            workSource={workSource}
            repo={teamRepo}
            sync={serverWork.sync}
          />
        </main>
      ) : view === 'checkin' ? (
        <main className="page">
          <CheckIn
            key={sprintId}
            sprint={sprint}
            members={team.members}
            currentUserId={team.currentUserId}
            locked={readOnly}
            checkins={checkins}
            onSave={handleSaveCheckin}
          />
        </main>
      ) : (
        <main className="page">
          <div className="page-head">
            <div className="page-title">
              <h1>{sprint ? `Sprint ${sprint.number}` : 'Backlog'}</h1>
              {sprint && (
                <span className="dates">
                  {formatDay(sprint.start)} – {formatDay(sprint.end)}
                </span>
              )}
            </div>
            <span className="progress">
              {donePoints} / {totalPoints} pts done
            </span>
            <span className="pill pill--ai">
              {sprintAiCount} AI log {sprintAiCount === 1 ? 'entry' : 'entries'}
            </span>
            {unlinked.length > 0 && (
              <button
                type="button"
                className="pill pill--alert"
                onClick={() => setShowUnlinked(true)}
                title="Commits and pull requests that no task key links to"
              >
                Unlinked work · {unlinked.length}
              </button>
            )}
            {!readOnly && (
              <div className="page-actions">
                <button type="button" className="secondary-button" onClick={() => setIsCreatingSprint(true)}>
                  New sprint
                </button>
                <button type="button" className="primary-button new-task" onClick={() => setIsCreating(true)}>
                  + New task
                </button>
              </div>
            )}
          </div>

          {setupLeft && (
            <GettingStarted steps={setup} onAction={setupAction} onHide={() => setHideSetup(true)} />
          )}

          <RubricCoverage coverage={coverage} onEdit={readOnly ? undefined : () => setIsEditingRubric(true)} />

          <Board
            tasks={visibleTasks}
            criteria={criteria}
            aiCounts={aiCountByTask(aiLog)}
            workCounts={workCountsByTask(work)}
            readOnly={readOnly}
            onOpen={setOpenKey}
            onMove={(key, status) => handleUpdate(key, { status })}
          />
        </main>
      )}

      {openTask && (
        <TaskPanel
          task={openTask}
          criteria={criteria}
          readOnly={readOnly}
          onChange={(changes) => handleUpdate(openTask.key, changes)}
          onToggleCriterion={(criterionId) => handleToggleCriterion(openTask.key, criterionId)}
          aiEntries={entriesForTask(aiLog, openTask.key)}
          linkedWork={workForTask(work, openTask.key)}
          onAddAi={(fields) => handleAddAi(openTask.key, fields)}
          onRemoveAi={handleRemoveAi}
          onClose={() => setOpenKey(null)}
        />
      )}

      {isCreating && !readOnly && (
        <NewTaskDialog
          nextKey={nextKey(tasks)}
          criteria={criteria}
          onCreate={handleCreate}
          onCancel={() => setIsCreating(false)}
        />
      )}

      {isTeamSettingsOpen && !readOnly && (
        <TeamSettingsDialog
          teamName={teamName}
          repo={teamRepo}
          onSave={handleSaveRepo}
          onClose={() => setIsTeamSettingsOpen(false)}
        />
      )}

      {isCreatingSprint && !readOnly && (
        <NewSprintDialog sprints={team.sprints} onCreate={handleCreateSprint} onCancel={() => setIsCreatingSprint(false)} />
      )}

      {showUnlinked && view === 'board' && sprint && (
        <DrillDown
          drill={{
            title: 'Unlinked work',
            subtitle: `Sprint ${sprint.number} · commits and PRs without a task key`,
            type: 'work',
            items: unlinked,
          }}
          criteria={criteria}
          onClose={() => setShowUnlinked(false)}
        />
      )}

      {isEditingRubric && !readOnly && (
        <RubricDialog criteria={criteria} onSave={handleSaveRubric} onCancel={() => setIsEditingRubric(false)} />
      )}
      {isInviteOpen && !readOnly && (
        <TeamInviteDialog teamName={session.team.name} onClose={() => setIsInviteOpen(false)} />
      )}
    </TeamContext.Provider>
  )
}
