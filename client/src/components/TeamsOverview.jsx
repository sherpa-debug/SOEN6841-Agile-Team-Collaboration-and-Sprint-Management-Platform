import { useEffect, useState } from 'react'
import { DEMO_TEAMS, demoTeamData } from '../data/demoTeams.js'
import { fetchAllTeams } from '../lib/teamApi.js'
import { shortDay } from '../lib/sprints.js'
import { attentionPoints, teamSummary } from '../lib/teamsOverview.js'

// Demo mode: the demo teams, read from this browser
const loadDemoTeams = async () => DEMO_TEAMS.map((team) => ({ id: team.id, name: team.name, data: demoTeamData(team.id) }))

function Stat({ value, label, alert = false }) {
  return (
    <div className={`team-stat${alert ? ' team-stat--alert' : ''}`}>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  )
}

function TeamCard({ team, onOpen }) {
  const summary = teamSummary(team.data)
  const flags = attentionPoints(summary)
  const { sprint, points, rubric } = summary

  return (
    <li className="team-card">
      <div className="team-card-head">
        <h2>{team.name}</h2>
        <span className="muted">
          {summary.members} {summary.members === 1 ? 'member' : 'members'}
          {sprint && ` · Sprint ${sprint.number}, ${shortDay(sprint.start)} – ${shortDay(sprint.end)}`}
        </span>
      </div>

      <div className="team-stats">
        <Stat value={points ? `${points.done} / ${points.total}` : '–'} label="points done" />
        <Stat value={`${rubric.covered} / ${rubric.total}`} label="rubric criteria with tasks" alert={rubric.missing.length > 0} />
        <Stat value={summary.linkedCommits} label="linked commits" />
        <Stat value={summary.unlinked} label="unlinked work" alert={summary.unlinked > 0} />
        <Stat value={summary.aiEntries} label="AI log entries" />
      </div>

      {flags.length > 0 ? (
        <ul className="team-flags" aria-label={`To look at in ${team.name}`}>
          {flags.map((flag) => (
            <li key={flag}>{flag}</li>
          ))}
        </ul>
      ) : (
        <p className="team-ok">Nothing to flag this sprint.</p>
      )}

      <button type="button" className="primary-button" onClick={() => onOpen(team.id)} aria-label={`Open ${team.name}`}>
        Open team
      </button>
    </li>
  )
}

// Every team of the course at a glance, for TAs and instructors (FR7, SP-12). Read-only:
// "Open team" shows that team's board, dashboard and check-ins without any way to change them.
export default function TeamsOverview({ live, onOpen }) {
  const [result, setResult] = useState({ status: 'loading', teams: [], error: '' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    ;(live ? fetchAllTeams() : loadDemoTeams())
      .then((teams) => {
        if (active) setResult({ status: 'ready', teams, error: '' })
      })
      .catch((error) => {
        if (active) setResult({ status: 'error', teams: [], error: error.message })
      })
    return () => {
      active = false
    }
  }, [live, attempt])

  function retry() {
    setResult({ status: 'loading', teams: [], error: '' })
    setAttempt((n) => n + 1)
  }

  return (
    <main className="page">
      <div className="page-head">
        <div className="page-title">
          <h1>All teams</h1>
          <span className="dates">Read-only view for TAs and instructors · current sprint of each team</span>
        </div>
      </div>

      {result.status === 'loading' && <p className="muted" aria-busy="true">Loading the teams…</p>}

      {result.status === 'error' && (
        <div className="app-notice" role="alert">
          <span>Could not load the teams: {result.error}</span>
          <button type="button" className="link-button" onClick={retry}>
            Try again
          </button>
        </div>
      )}

      {result.status === 'ready' && result.teams.length === 0 && (
        <p className="muted">No team has been created in this course yet.</p>
      )}

      {result.status === 'ready' && result.teams.length > 0 && (
        <ul className="teams-grid">
          {result.teams.map((team) => (
            <TeamCard key={team.id} team={team} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </main>
  )
}
