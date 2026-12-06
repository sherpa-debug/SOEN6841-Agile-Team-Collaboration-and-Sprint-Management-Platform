import cors from 'cors'
import express from 'express'
import healthRouter from './routes/health.js'
import { createAuthRouter } from './routes/auth.js'
import { createTeamsRouter } from './routes/teams.js'
import { createTeamDataRouter } from './routes/team-data.js'

const app = express()
app.set('trust proxy', 1)

function getClientOrigin() {
  const configuredOrigin = process.env.CLIENT_ORIGIN
  return configuredOrigin
    ? new URL(configuredOrigin).origin
    : 'http://localhost:5173'
}

app.use(cors({
  origin: getClientOrigin(),
  allowedHeaders: ['Content-Type', 'Authorization'],
}))
app.use(express.json({ limit: '1mb' }))

app.get('/', (_request, response) => {
  response.json({
    name: 'SprintProof API',
    status: 'running',
    info: '/api',
  })
})

app.get('/api', (_request, response) => {
  response.json({
    name: 'SprintProof API',
    version: '0.1.0',
    endpoints: [
      '/api/health',
      '/api/health/database',
      '/api/auth/github',
      '/api/auth/callback',
      '/api/auth/session',
      '/api/auth/logout',
      '/api/teams',
      '/api/teams/invites',
      '/api/teams/join',
    ],
  })
})

app.use('/api/health', healthRouter)
const authRouter = createAuthRouter()
app.use('/api', authRouter)
// GET /api/teams for staff (SP-12), then the team data routes the screens call (SP-20, docs/data-api.md)
app.use('/api', createTeamsRouter())
app.use('/api', createTeamDataRouter())

app.use((_request, response) => {
  response.status(404).json({ error: 'Not found' })
})

app.use((error, _request, response, _next) => {
  console.error(error)
  response.status(500).json({ error: 'Internal server error' })
})

export default app
