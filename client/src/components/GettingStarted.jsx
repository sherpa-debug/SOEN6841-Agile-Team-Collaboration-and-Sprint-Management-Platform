// "Set up your team" checklist on a new team's board (NFR1). Steps tick themselves; each open step
// has a button that opens the right form. Gone once every step is done, or when hidden.
export default function GettingStarted({ steps, onAction, onHide }) {
  const doneCount = steps.filter((s) => s.done).length

  return (
    <section className="setup-card" aria-labelledby="setup-title">
      <div className="setup-head">
        <div>
          <h2 id="setup-title">Set up your team</h2>
          <p className="muted">
            {doneCount} of {steps.length} done · about 10 minutes in all
          </p>
        </div>
        <button type="button" className="link-button" onClick={onHide}>
          Hide
        </button>
      </div>
      <div
        className="setup-progress"
        role="progressbar"
        aria-label="Team setup"
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={doneCount}
      >
        <span style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ol className="setup-steps">
        {steps.map((step) => (
          <li key={step.id} className={step.done ? 'is-done' : ''}>
            <span className="setup-check" aria-hidden="true">
              {step.done ? '✓' : ''}
            </span>
            <span className="setup-label">
              {step.label}
              {step.done && <span className="visually-hidden"> (done)</span>}
            </span>
            {!step.done && onAction(step.id) && (
              <button type="button" className="secondary-button setup-action" onClick={onAction(step.id)}>
                {step.action}
              </button>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
