// Sprints: a team plans the next one with "New sprint". Days are "YYYY-MM-DD" strings.
import { loadJSON, saveJSON } from './storage.js'

const STORAGE_KEY = 'sprintproof.sprints.v1'
export const SPRINT_DAYS = 14 // the usual length: two weeks

// Demo mode keeps the sprints in the browser, like the tasks
export function loadSprints(fallback, storage) {
  const saved = loadJSON(STORAGE_KEY, null, storage)
  return Array.isArray(saved) && saved.length > 0 ? saved : fallback
}

export function saveSprints(sprints, storage) {
  saveJSON(STORAGE_KEY, sprints, storage)
}

// "2026-12-07" + 13 -> "2026-12-20" (noon UTC, so a time change never moves the day)
export function addDays(day, count) {
  const date = new Date(`${day}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + count)
  return date.toISOString().slice(0, 10)
}

// "2026-12-07" -> "Dec 7"
export const shortDay = (day) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') && !Number.isNaN(new Date(`${value}T12:00:00Z`).getTime())

// What the form starts with: the next number, the day after the last sprint, two weeks long
export function suggestSprint(sprints, today = new Date()) {
  const last = [...sprints].sort((a, b) => a.number - b.number).at(-1)
  const start = last ? addDays(last.end, 1) : today.toLocaleDateString('en-CA')
  return { number: (last?.number ?? 0) + 1, start, end: addDays(start, SPRINT_DAYS - 1) }
}

// Problems with the dates, as { start, end } messages (empty when the sprint can be created)
export function sprintErrors({ start, end }, sprints) {
  if (!isDay(start)) return { start: 'Choose a start date.' }
  if (!isDay(end)) return { end: 'Choose an end date.' }
  if (end < start) return { end: 'The sprint must end on or after its start date.' }
  const clash = sprints.find((s) => start <= s.end && s.start <= end)
  if (clash) return { start: `These dates overlap Sprint ${clash.number} (${shortDay(clash.start)} – ${shortDay(clash.end)}).` }
  return {}
}

// Add a sprint with the next number. Returns the sprints unchanged when the dates are not valid.
export function createSprint(sprints, { start, end }) {
  if (Object.keys(sprintErrors({ start, end }, sprints)).length > 0) return sprints
  const sprint = {
    id: Math.max(0, ...sprints.map((s) => s.id)) + 1,
    number: Math.max(0, ...sprints.map((s) => s.number)) + 1,
    start,
    end,
  }
  return [...sprints, sprint]
}
