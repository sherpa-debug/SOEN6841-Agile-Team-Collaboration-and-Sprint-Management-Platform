const apiOrigin = (import.meta.env.VITE_API_ORIGIN || '').replace(/\/+$/, '')
const ACCESS_TOKEN_KEY = 'sp_token'

function captureAccessToken() {
  if (typeof window === 'undefined') return
  const fragment = new URLSearchParams(window.location.hash.slice(1))
  const token = fragment.get('token')
  if (!token) return

  window.localStorage.setItem(ACCESS_TOKEN_KEY, token)
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
}

captureAccessToken()

export function clearAccessToken() {
  if (typeof window !== 'undefined') window.localStorage.removeItem(ACCESS_TOKEN_KEY)
}

export function apiUrl(path) {
  return `${apiOrigin}${path}`
}

export async function apiRequest(path, { method = 'GET', body } = {}) {
  const token = typeof window === 'undefined' ? null : window.localStorage.getItem(ACCESS_TOKEN_KEY)
  const response = await fetch(apiUrl(path), {
    method,
    credentials: 'omit',
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

  let data
  try {
    data = await response.json()
  } catch {
    // An HTML page instead of JSON means no API is running behind this address
    const error = new Error('The sign-in server is not available right now.')
    error.code = 'NO_API'
    throw error
  }
  if (!response.ok) throw new Error(data.error || 'The request could not be completed.')
  if (data.accessToken && typeof window !== 'undefined') {
    window.localStorage.setItem(ACCESS_TOKEN_KEY, data.accessToken)
  }
  return data
}
