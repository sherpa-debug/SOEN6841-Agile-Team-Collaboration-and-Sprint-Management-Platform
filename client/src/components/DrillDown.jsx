import { useEffect } from 'react'
import { memberName, useTeam } from '../teamContext.js'
import { useReturnFocus } from '../lib/useReturnFocus.js'

// "2026-11-17T18:30" -> "Nov 17, 18:30"
function formatWhen(value) {
  const d = new Date(value)
  const day = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return value.includes('T') ? `${day}, ${time}` : day
}

// Member names come from the team on screen (sample team in demo mode, the real one after sign-in)
function useName() {
  const { members } = useTeam()
  return (id) => memberName(members, id)
}

function TaskItem({ task, criteria }) {
  const name = useName()
  const tags = criteria.filter((c) => (task.criteria ?? []).includes(c.id)).map((c) => c.name)
  return (
    <>
      <p className="drill-main">
        <strong>{task.key}</strong> · {task.title}
      </p>
      <p className="drill-meta">
        {task.points} pts · {name(task.assigneeId)}
        {tags.length > 0 && ` · ${tags.join(', ')}`}
      </p>
    </>
  )
}

function WorkItem({ item }) {
  const name = useName()
  return (
    <>
      <p className="drill-main">
        <span className={`work-kind work-kind--${item.kind}`}>{item.kind === 'pr' ? 'PR' : 'Commit'}</span>{' '}
        <code>{item.id}</code> {item.label}
      </p>
      <p className="drill-meta">
        {name(item.authorId)} · {formatWhen(item.date)} ·{' '}
        {item.taskKey ? `linked to ${item.taskKey}` : <span className="unlinked">not linked to a task</span>}
      </p>
    </>
  )
}

function AiItem({ entry }) {
  const name = useName()
  return (
    <>
      <p className="drill-main">
        <strong>{entry.tool}</strong> · {entry.purpose}
      </p>
      <p className="drill-meta">
        {entry.taskKey} · {name(entry.userId)} · {entry.verified ? `checked: ${entry.check || 'yes'}` : 'not checked yet'}
      </p>
    </>
  )
}

function CheckinItem({ checkin }) {
  return (
    <>
      <p className="drill-main">
        <span className="drill-stars" aria-label={`${checkin.rating} out of 5`}>
          {'★'.repeat(checkin.rating)}
          <span className="drill-stars-off">{'★'.repeat(5 - checkin.rating)}</span>
        </span>{' '}
        {checkin.comment}
      </p>
      <p className="drill-meta">Submitted {formatWhen(checkin.updatedAt)} · rater not shown</p>
    </>
  )
}

// Side panel listing exactly the items behind a number (NFR5, test T14)
export default function DrillDown({ drill, criteria, onClose }) {
  useReturnFocus()
  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose])

  return (
    <div className="overlay" onClick={onClose}>
      <aside
        className="panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drill-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="panel-head">
          <span className="card-key">{drill.subtitle}</span>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close" autoFocus>
            ×
          </button>
        </div>
        <h2 id="drill-title">{drill.title}</h2>
        <p className="muted drill-count">
          {drill.items.length} {drill.items.length === 1 ? 'item' : 'items'} counted
        </p>

        {drill.items.length === 0 ? (
          <p className="muted">Nothing counted yet.</p>
        ) : (
          <ul className="drill-list">
            {drill.items.map((item) => (
              <li key={`${drill.type}-${item.key ?? item.id}`} className="drill-item">
                {drill.type === 'task' && <TaskItem task={item} criteria={criteria} />}
                {drill.type === 'work' && <WorkItem item={item} />}
                {drill.type === 'ai' && <AiItem entry={item} />}
                {drill.type === 'checkin' && <CheckinItem checkin={item} />}
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  )
}
