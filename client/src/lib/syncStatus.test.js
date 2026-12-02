import { describe, expect, it } from 'vitest'
import { syncNote, timeAgo } from './syncStatus.js'
import { normalizeTeamData } from './teamApi.js'

const now = new Date('2026-12-07T14:00:00Z')
const minutesAgo = (n) => new Date(now.getTime() - n * 60000).toISOString()

describe('when GitHub was last synced', () => {
  it('says how long ago in plain words', () => {
    expect(timeAgo(minutesAgo(0.5), now)).toBe('just now')
    expect(timeAgo(minutesAgo(4), now)).toBe('4 min ago')
    expect(timeAgo(minutesAgo(125), now)).toBe('2 h ago')
    expect(timeAgo(minutesAgo(26 * 60), now)).toMatch(/^Dec 6/)
  })

  it('confirms a recent sync', () => {
    expect(syncNote({ status: 'ok', lastSyncAt: minutesAgo(4) }, now)).toEqual({
      tone: 'ok',
      text: "Commits and pull requests come from the team's GitHub repository · synced 4 min ago.",
    })
  })

  it('warns when the sync failed, never ran, or missed three runs', () => {
    const failed = syncNote({ status: 'error', lastSyncAt: minutesAgo(25), lastError: 'GitHub rate limit' }, now)
    expect(failed.tone).toBe('warning')
    expect(failed.text).toBe('The last GitHub sync failed 25 min ago (GitHub rate limit). Commits and pull requests may be out of date.')
    expect(syncNote({ status: 'never', lastSyncAt: null }, now).tone).toBe('warning')
    expect(syncNote({ status: 'ok', lastSyncAt: minutesAgo(45) }, now).text).toMatch(/^Last synced from GitHub 45 min ago/)
  })

  it('keeps the plain note when the server does not send the sync time', () => {
    expect(syncNote(null, now).tone).toBe('ok')
    expect(normalizeTeamData({}).sync).toBeNull()
    expect(normalizeTeamData({ sync: { lastSyncAt: '2026-12-07T13:56:00Z' } }).sync).toEqual({
      lastSyncAt: '2026-12-07T13:56:00Z',
      status: 'ok',
      lastError: '',
    })
  })
})
