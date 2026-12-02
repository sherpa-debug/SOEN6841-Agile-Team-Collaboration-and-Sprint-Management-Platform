// The team's GitHub repository, as "owner/name" (what the sync reads, FR4).
// People paste it in many forms: owner/name, the repository's link, or a clone address.
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/
const NAME = /^[A-Za-z0-9._-]{1,100}$/

// "https://github.com/sherpa-debug/sprintproof/tree/main" -> "sherpa-debug/sprintproof" (null if not a repository)
export function parseRepo(input) {
  const text = String(input ?? '')
    .trim()
    .replace(/^git@github\.com:/i, '')
    .replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, '')
  const [owner, rawName] = text.split(/[?#]/)[0].split('/').filter(Boolean)
  const name = (rawName ?? '').replace(/\.git$/i, '')
  if (!owner || !OWNER.test(owner) || !NAME.test(name) || name === '.' || name === '..') return null
  return `${owner}/${name}`
}

export const repoUrl = (repo) => `https://github.com/${repo}`

export const REPO_HELP = 'Write it as owner/name, or paste the repository’s GitHub link.'
