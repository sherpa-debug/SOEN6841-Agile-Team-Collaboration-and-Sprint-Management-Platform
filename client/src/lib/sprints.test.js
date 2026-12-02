import { describe, expect, it } from 'vitest'
import { addDays, createSprint, loadSprints, saveSprints, sprintErrors, suggestSprint } from './sprints.js'

const sprints = [
  { id: 1, number: 1, start: '2026-11-09', end: '2026-11-22' },
  { id: 2, number: 2, start: '2026-11-23', end: '2026-12-07' },
]

function fakeStorage() {
  const data = new Map()
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) }
}

describe('planning the next sprint', () => {
  it('counts days across months and a time change', () => {
    expect(addDays('2026-12-07', 13)).toBe('2026-12-20')
    expect(addDays('2026-10-31', 2)).toBe('2026-11-02') // clocks go back on Nov 1
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('suggests the next number, starting the day after the last sprint, for two weeks', () => {
    expect(suggestSprint(sprints)).toEqual({ number: 3, start: '2026-12-08', end: '2026-12-21' })
  })

  it('starts a new team on today', () => {
    expect(suggestSprint([], new Date('2026-12-02T10:00:00'))).toEqual({ number: 1, start: '2026-12-02', end: '2026-12-15' })
  })

  it('accepts dates after the last sprint and adds Sprint 3', () => {
    expect(sprintErrors({ start: '2026-12-08', end: '2026-12-21' }, sprints)).toEqual({})
    const next = createSprint(sprints, { start: '2026-12-08', end: '2026-12-21' })
    expect(next.at(-1)).toEqual({ id: 3, number: 3, start: '2026-12-08', end: '2026-12-21' })
  })

  it('refuses missing dates, an end before the start, and dates that overlap a sprint', () => {
    expect(sprintErrors({ start: '', end: '2026-12-21' }, sprints).start).toBe('Choose a start date.')
    expect(sprintErrors({ start: '2026-12-08', end: '' }, sprints).end).toBe('Choose an end date.')
    expect(sprintErrors({ start: '2026-12-10', end: '2026-12-08' }, sprints).end).toMatch(/on or after/)
    expect(sprintErrors({ start: '2026-12-07', end: '2026-12-20' }, sprints).start).toBe('These dates overlap Sprint 2 (Nov 23 – Dec 7).')
    expect(createSprint(sprints, { start: '2026-12-07', end: '2026-12-20' })).toBe(sprints) // nothing added
  })

  it('keeps added sprints in demo mode, and uses the built-in ones until then', () => {
    const storage = fakeStorage()
    expect(loadSprints(sprints, storage)).toBe(sprints)
    const next = createSprint(sprints, { start: '2026-12-08', end: '2026-12-21' })
    saveSprints(next, storage)
    expect(loadSprints(sprints, storage)).toEqual(next)
  })
})
