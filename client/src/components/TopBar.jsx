import Avatar from './Avatar.jsx'
import Logo from './Logo.jsx'
import { useTeam } from '../teamContext.js'

// overview: the All teams page (no team open, so no pages or sprints to choose).
// teamName: the team on screen; onAllTeams: back to All teams (TAs and instructors).
export default function TopBar({
  view,
  sprintId,
  session,
  readOnly = false,
  role,
  onSprintChange,
  onSignOut,
  onInvite,
  onSettings,
  overview = false,
  teamName,
  onAllTeams,
}) {
  const { sprints, currentUserId } = useTeam()
  const me = { id: currentUserId ?? 1, name: session.name, avatarUrl: session.avatarUrl }

  function handleChange(event) {
    const value = event.target.value
    onSprintChange(value === 'backlog' ? 'backlog' : Number(value))
  }

  return (
    <header className="topbar">
      <div className="topbar-brand">
        <Logo />
        {!overview && <span className="team-chip">{teamName ?? session.team.name}</span>}
        {readOnly && <span className="team-chip">{role === 'instructor' ? 'Instructor' : 'TA'} · read-only</span>}
      </div>

      <nav className="topbar-nav" aria-label="Main">
        {onAllTeams && (
          <button type="button" className="nav-link nav-back" onClick={onAllTeams}>
            ← All teams
          </button>
        )}
        {overview ? (
          <span className="nav-link active" aria-current="page">
            All teams
          </span>
        ) : (
          <>
            <a
              className={`nav-link${view === 'board' ? ' active' : ''}`}
              href="#board"
              aria-current={view === 'board' ? 'page' : undefined}
            >
              Board
            </a>
            <a
              className={`nav-link${view === 'dashboard' ? ' active' : ''}`}
              href="#dashboard"
              aria-current={view === 'dashboard' ? 'page' : undefined}
            >
              Dashboard
            </a>
            <a
              className={`nav-link${view === 'checkin' ? ' active' : ''}`}
              href="#checkin"
              aria-current={view === 'checkin' ? 'page' : undefined}
            >
              Check-in
            </a>
          </>
        )}
      </nav>

      <div className="topbar-right">
        <label className="visually-hidden" htmlFor="sprint-select">
          Sprint
        </label>
        {!overview && (
          <select id="sprint-select" className="sprint-select" value={String(sprintId)} onChange={handleChange}>
            {sprints.map((s) => (
              <option key={s.id} value={s.id}>
                Sprint {s.number}
              </option>
            ))}
            <option value="backlog">Backlog</option>
          </select>
        )}
        <Avatar member={me} light />
        {!readOnly && onSettings && (
          <button type="button" className="topbar-settings" onClick={onSettings} aria-label="Team settings" title="Team settings">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
              <path
                fill="currentColor"
                d="M19.14 12.94c.04-.3.06-.61.06-.94s-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96a7 7 0 0 0-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84a.47.47 0 0 0-.47.41l-.36 2.54a7.4 7.4 0 0 0-1.62.94l-2.39-.96a.48.48 0 0 0-.59.22L2.74 8.87a.47.47 0 0 0 .12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54a7 7 0 0 0 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.47.47 0 0 0-.12-.61l-2.01-1.58ZM12 15.6a3.6 3.6 0 1 1 0-7.2 3.6 3.6 0 0 1 0 7.2Z"
              />
            </svg>
          </button>
        )}
        {!readOnly && onInvite && <button type="button" className="topbar-invite" onClick={onInvite}>Invite</button>}
        {onSignOut && (
          <button type="button" className="topbar-signout" onClick={onSignOut}>
            Sign out
          </button>
        )}
      </div>
    </header>
  )
}
