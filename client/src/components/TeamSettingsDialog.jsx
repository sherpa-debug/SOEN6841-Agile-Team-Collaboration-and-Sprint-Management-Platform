import { useEffect, useState } from 'react'
import { parseRepo, REPO_HELP, repoUrl } from '../lib/repo.js'
import { useReturnFocus } from '../lib/useReturnFocus.js'

// Team settings: the GitHub repository the sync reads (FR4, NFR1). onSave(repo) may return a
// promise (real sign-in); if it fails, the message stays in this window so the user can try again.
export default function TeamSettingsDialog({ teamName, repo, onSave, onClose }) {
  useReturnFocus()
  const [value, setValue] = useState(repo ?? '')
  const [error, setError] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose])

  async function handleSubmit(event) {
    event.preventDefault()
    const parsed = parseRepo(value)
    if (!parsed) {
      setError(`That is not a GitHub repository. ${REPO_HELP}`)
      return
    }
    setIsSaving(true)
    try {
      await onSave(parsed)
      onClose()
    } catch (saveError) {
      setError(`Not saved: ${saveError.message}`)
      setIsSaving(false)
    }
  }

  return (
    <div className="overlay dialog-overlay" onClick={onClose}>
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="team-settings-title"
        onClick={(event) => event.stopPropagation()}
        onSubmit={handleSubmit}
        noValidate
      >
        <h2 id="team-settings-title">Team settings</h2>
        <p className="hint">
          <strong>{teamName}</strong>. SprintProof reads this repository&apos;s commits and pull requests every 10 minutes and
          links them to tasks by key (SP-n).
        </p>

        <label className="field">
          <span>GitHub repository</span>
          <input
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              setError('')
            }}
            placeholder="owner/name"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(error)}
            aria-describedby="repo-help"
            autoFocus
          />
          {error ? (
            <span className="field-error" id="repo-help" role="alert">
              {error}
            </span>
          ) : (
            <small className="field-help" id="repo-help">
              {REPO_HELP}
              {repo && (
                <>
                  {' '}
                  Now linked:{' '}
                  <a href={repoUrl(repo)} target="_blank" rel="noreferrer">
                    {repo}
                  </a>
                </>
              )}
            </small>
          )}
        </label>

        <div className="dialog-actions">
          <button type="button" className="secondary-button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary-button" disabled={isSaving}>
            {isSaving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  )
}
