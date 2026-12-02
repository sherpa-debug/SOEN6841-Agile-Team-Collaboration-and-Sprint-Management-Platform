import { useEffect, useState } from 'react'
import { addDays, SPRINT_DAYS, sprintErrors, suggestSprint } from '../lib/sprints.js'
import { useReturnFocus } from '../lib/useReturnFocus.js'

// Form to plan the next sprint. Its number is given automatically; the dates start
// the day after the last sprint and cover two weeks, and can be changed.
export default function NewSprintDialog({ sprints, onCreate, onCancel }) {
  useReturnFocus()
  const [suggested] = useState(() => suggestSprint(sprints))
  const [start, setStart] = useState(suggested.start)
  const [end, setEnd] = useState(suggested.end)
  const [endTouched, setEndTouched] = useState(false)
  const [showErrors, setShowErrors] = useState(false)
  const errors = sprintErrors({ start, end }, sprints)

  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onCancel])

  function changeStart(value) {
    setStart(value)
    // Until the end date is edited by hand, keep the sprint two weeks long
    if (!endTouched && value) setEnd(addDays(value, SPRINT_DAYS - 1))
  }

  function handleSubmit(event) {
    event.preventDefault()
    if (Object.keys(errors).length > 0) {
      setShowErrors(true)
      return
    }
    onCreate({ start, end })
  }

  return (
    <div className="overlay dialog-overlay" onClick={onCancel}>
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sprint-dialog-title"
        onClick={(event) => event.stopPropagation()}
        onSubmit={handleSubmit}
        noValidate
      >
        <h2 id="sprint-dialog-title">New sprint</h2>
        <p className="hint">
          This will be <strong>Sprint {suggested.number}</strong>. Its peer check-in stays open until the last day.
        </p>

        <div className="field-grid">
          <label className="field">
            <span>Start date</span>
            <input
              type="date"
              value={start}
              onChange={(e) => changeStart(e.target.value)}
              aria-invalid={showErrors && Boolean(errors.start)}
              aria-describedby={showErrors && errors.start ? 'sprint-start-error' : undefined}
              required
              autoFocus
            />
            {showErrors && errors.start && (
              <span className="field-error" id="sprint-start-error">
                {errors.start}
              </span>
            )}
          </label>

          <label className="field">
            <span>End date</span>
            <input
              type="date"
              value={end}
              min={start || undefined}
              onChange={(e) => {
                setEnd(e.target.value)
                setEndTouched(true)
              }}
              aria-invalid={showErrors && Boolean(errors.end)}
              aria-describedby={showErrors && errors.end ? 'sprint-end-error' : undefined}
              required
            />
            {showErrors && errors.end && (
              <span className="field-error" id="sprint-end-error">
                {errors.end}
              </span>
            )}
          </label>
        </div>

        <div className="dialog-actions">
          <button type="button" className="secondary-button" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="primary-button">
            Create Sprint {suggested.number}
          </button>
        </div>
      </form>
    </div>
  )
}
