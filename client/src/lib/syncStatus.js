// "Synced from GitHub 4 min ago": shows on the dashboard whether its commits and PRs are current.
// The server's sync (SP-9) runs every 10 minutes and records when it last ran and how it went.
export const SYNC_EVERY_MINUTES = 10
const STALE_AFTER_MINUTES = 3 * SYNC_EVERY_MINUTES // three missed runs

// "just now", "4 min ago", "2 h ago", or "Dec 1, 2:05 PM" after a day
export function timeAgo(iso, now = new Date()) {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`
  return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

// sync: { lastSyncAt, status: 'never' | 'ok' | 'error', lastError } from the API, or null when the
// server does not send it. Returns { tone: 'ok' | 'warning', text } for the dashboard note.
export function syncNote(sync, now = new Date()) {
  if (!sync) return { tone: 'ok', text: "Commits and pull requests come from the team's GitHub repository." }
  if (sync.status === 'never' || !sync.lastSyncAt) {
    return { tone: 'warning', text: 'GitHub has not been synced yet for this team, so commits and pull requests are still empty.' }
  }
  const when = timeAgo(sync.lastSyncAt, now)
  if (sync.status === 'error') {
    const reason = sync.lastError ? ` (${sync.lastError})` : ''
    return { tone: 'warning', text: `The last GitHub sync failed ${when}${reason}. Commits and pull requests may be out of date.` }
  }
  const minutes = (now.getTime() - new Date(sync.lastSyncAt).getTime()) / 60000
  if (minutes > STALE_AFTER_MINUTES) {
    return { tone: 'warning', text: `Last synced from GitHub ${when}; it should run every ${SYNC_EVERY_MINUTES} minutes, so recent work may be missing.` }
  }
  return { tone: 'ok', text: `Commits and pull requests come from the team's GitHub repository · synced ${when}.` }
}
