import { describe, expect, it } from 'vitest'
import { parseRepo, repoUrl } from './repo.js'
import { setupSteps } from './setup.js'

describe('linking the team\'s GitHub repository', () => {
  it('reads owner/name from what people paste', () => {
    const repo = 'sherpa-debug/SOEN6841-Agile-Team-Collaboration-and-Sprint-Management-Platform'
    for (const input of [
      repo,
      ` ${repo} `,
      `https://github.com/${repo}`,
      `https://github.com/${repo}/`,
      `https://www.github.com/${repo}/tree/main/client`,
      `github.com/${repo}.git`,
      `git@github.com:${repo}.git`,
      `https://github.com/${repo}?tab=readme`,
    ]) {
      expect(parseRepo(input)).toBe(repo)
    }
    expect(repoUrl('a/b')).toBe('https://github.com/a/b')
  })

  it('refuses what is not a repository', () => {
    for (const input of ['', 'sprintproof', 'https://github.com/sherpa-debug', '-bad/name', 'owner/..', 'owner/has space']) {
      expect(parseRepo(input)).toBeNull()
    }
  })
})

describe('setting up a new team (NFR1)', () => {
  const empty = { repo: null, criteria: [], sprints: [], members: [{ id: 1 }], tasks: [] }

  it('starts with every step to do', () => {
    expect(setupSteps(empty).filter((s) => !s.done).map((s) => s.id)).toEqual(['repo', 'rubric', 'sprint', 'invite', 'task'])
  })

  it('ticks each step as soon as the team has done it', () => {
    const steps = setupSteps({ ...empty, repo: 'a/b', criteria: [{ id: 1 }], members: [{ id: 1 }, { id: 2 }] })
    expect(steps.filter((s) => s.done).map((s) => s.id)).toEqual(['repo', 'rubric', 'invite'])
  })
})
