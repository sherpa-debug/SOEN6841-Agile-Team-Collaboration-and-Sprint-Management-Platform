import { describe, expect, it } from 'vitest'
import { MEMBERS, SAMPLE_CRITERIA, SPRINTS, STATUSES } from './sampleData.js'
import { DEMO_AI_LOG, DEMO_TASKS } from './demoData.js'
import { DEMO_COMMITS, DEMO_PULL_REQUESTS, SNAPSHOT_DATE } from './demoWork.js'
import { findKey, linkWork } from '../lib/contribution.js'
import { checkinState } from '../lib/checkin.js'

// Demo mode is the backup for the D5 demo, so its data must hold together like real data
describe('demo mode data', () => {
  const memberIds = MEMBERS.map((m) => m.id)
  const taskKeys = DEMO_TASKS.map((t) => t.key)

  it('gives every task a unique key, a real assignee, sprint, status and criteria', () => {
    expect(new Set(taskKeys).size).toBe(taskKeys.length)
    for (const task of DEMO_TASKS) {
      expect(task.key).toMatch(/^SP-\d+$/)
      expect(memberIds).toContain(task.assigneeId)
      expect(SPRINTS.map((s) => s.id)).toContain(task.sprintId)
      expect(STATUSES.map((s) => s.id)).toContain(task.status)
      for (const id of task.criteria) expect(SAMPLE_CRITERIA.map((c) => c.id)).toContain(id)
    }
  })

  it('points every AI entry at a demo task and a member, with how it was checked', () => {
    expect(new Set(DEMO_AI_LOG.map((e) => e.id)).size).toBe(DEMO_AI_LOG.length)
    for (const entry of DEMO_AI_LOG) {
      expect(taskKeys).toContain(entry.taskKey)
      expect(memberIds).toContain(entry.userId)
      expect(entry.verified && entry.check.length > 0).toBe(true)
    }
  })

  it('has a repository snapshot written by team members only', () => {
    expect(SNAPSHOT_DATE).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(DEMO_COMMITS.length).toBeGreaterThan(0)
    for (const item of [...DEMO_COMMITS, ...DEMO_PULL_REQUESTS]) expect(memberIds).toContain(item.authorId)
  })

  it('links every commit and PR that names a demo task to that task (T4)', () => {
    const work = linkWork(DEMO_COMMITS, DEMO_PULL_REQUESTS, DEMO_TASKS)
    for (const item of work) {
      const named = findKey(item.label)
      if (named && taskKeys.includes(named)) expect(item.taskKey).not.toBeNull()
    }
  })

  it('keeps the Sprint 2 check-in open on the demo day (Dec 7)', () => {
    expect(checkinState(SPRINTS[1], new Date('2026-12-07T14:00:00'))).toBe('open')
  })
})
