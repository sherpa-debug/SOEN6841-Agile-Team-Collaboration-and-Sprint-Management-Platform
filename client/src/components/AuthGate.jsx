import { useState } from 'react'
import { joinDemoTeam, normalizeInviteCode } from '../lib/auth.js'
import { parseRepo, REPO_HELP } from '../lib/repo.js'
import { apiRequest, apiUrl } from '../lib/api.js'

export default function AuthGate({ session, onSessionChange, initialError = '', onDemo }) {
  const params = new URLSearchParams(window.location.search)
  const [inviteCode, setInviteCode] = useState(() => params.get('invite') || '')
  const [teamName, setTeamName] = useState('')
  const [teamRepo, setTeamRepo] = useState('') // optional: can also be linked later in Team settings
  const [error, setError] = useState(() => initialError || (
    params.has('authError') ? 'GitHub sign-in was cancelled or could not be completed.' : ''
  ))
  const [isSubmitting, setIsSubmitting] = useState(false)

  function handleGitHubSignIn() {
    setError('')
    const returnTo = `${window.location.pathname}${window.location.search}`
    window.location.assign(apiUrl(`/api/auth/github?returnTo=${encodeURIComponent(returnTo)}`))
  }

  async function handleJoin(event) {
    event.preventDefault()
    setIsSubmitting(true)
    setError('')
    if (session?.demo) {
      const result = joinDemoTeam(inviteCode, session)
      if (result.ok) onSessionChange(result.session)
      else setError(result.error)
      setIsSubmitting(false)
      return
    }
    try {
      const { session: nextSession } = await apiRequest('/api/teams/join', {
        method: 'POST',
        body: { code: normalizeInviteCode(inviteCode) },
      })
      onSessionChange(nextSession)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleCreateTeam(event) {
    event.preventDefault()
    const repo = teamRepo.trim() ? parseRepo(teamRepo) : null
    if (teamRepo.trim() && !repo) {
      setError(`That is not a GitHub repository. ${REPO_HELP}`)
      return
    }
    setIsSubmitting(true)
    setError('')
    try {
      const { session: nextSession } = await apiRequest('/api/teams', {
        method: 'POST',
        body: repo ? { name: teamName, repo } : { name: teamName },
      })
      onSessionChange(nextSession)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleSignOut() {
    if (session?.demo) {
      onSessionChange(null)
      return
    }
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' })
      onSessionChange(null)
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  if (!session) {
    return (
      <main className="auth-page">
        <section className="auth-card" aria-labelledby="auth-title">
          <div className="auth-logo">SprintProof</div>
          <h1 id="auth-title">Welcome to SprintProof</h1>
          <p>Sign in with GitHub to track and manage your team's sprint work.</p>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button type="button" className="github-button" onClick={onDemo || handleGitHubSignIn}>
            <span className="github-mark" aria-hidden="true">GH</span>
            Sign in with GitHub
          </button>
        </section>
      </main>
    )
  }

  if (!session.team) {
    return (
      <main className="auth-page">
        <section className="auth-card" aria-labelledby="join-title">
          <div className="auth-user">
            {session.avatarUrl ? (
              <img src={session.avatarUrl} alt="" />
            ) : (
              <span>{session.name.slice(0, 2).toUpperCase() || 'GH'}</span>
            )}
            <div>
              <strong>{session.name}</strong>
              <small>@{session.login}</small>
            </div>
          </div>
          <h1 id="join-title">Join or create a team</h1>
          <p>{session.demo ? 'Demo mode: enter a team code.' : 'Use an invitation shared by a teammate, or start a new team.'}</p>
          {session.demo && (
            <p className="auth-hint">Students: ALPHA24 or SPRINT1. Staff (read-only): TA6841 or PROF6841.</p>
          )}
          <form className="invite-form" onSubmit={handleJoin}>
            <label htmlFor="invite-code">Invitation code</label>
            <input
              id="invite-code"
              name="inviteCode"
              value={inviteCode}
              onChange={(event) => {
                setInviteCode(event.target.value)
                setError('')
              }}
              placeholder="Paste an invitation code"
              autoComplete="off"
              autoCapitalize="characters"
              required
            />
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button type="submit" className="primary-button" disabled={isSubmitting}>
              {isSubmitting ? 'Joining…' : 'Join team'}
            </button>
          </form>
          {!session.demo && (
            <>
              <div className="auth-divider"><span>or create a team</span></div>
              <form className="invite-form" onSubmit={handleCreateTeam}>
                <label htmlFor="team-name">Team name</label>
                <input
                  id="team-name"
                  name="teamName"
                  className="team-name-input"
                  value={teamName}
                  onChange={(event) => {
                    setTeamName(event.target.value)
                    setError('')
                  }}
                  minLength={2}
                  maxLength={60}
                  placeholder="e.g. Product team"
                  required
                />
                <label htmlFor="team-repo">
                  GitHub repository <span className="optional">(optional, can be added later)</span>
                </label>
                <input
                  id="team-repo"
                  name="teamRepo"
                  value={teamRepo}
                  onChange={(event) => {
                    setTeamRepo(event.target.value)
                    setError('')
                  }}
                  placeholder="owner/name or the repository's link"
                  autoComplete="off"
                  spellCheck={false}
                />
                <button type="submit" className="primary-button" disabled={isSubmitting}>
                  {isSubmitting ? 'Creating…' : 'Create team'}
                </button>
              </form>
            </>
          )}
          <button type="button" className="link-button auth-signout" onClick={handleSignOut}>
            Sign out
          </button>
        </section>
      </main>
    )
  }

  return null
}
