// The team the screens show: its members, its sprints and the signed-in member.
// Demo mode uses the sample team; a real sign-in uses the team loaded from the API.
import { createContext, useContext } from 'react'
import { CURRENT_USER_ID, MEMBERS, SPRINTS } from './data/sampleData.js'

export const DEMO_TEAM = Object.freeze({ members: MEMBERS, sprints: SPRINTS, currentUserId: CURRENT_USER_ID })

export const TeamContext = createContext(DEMO_TEAM)

export const useTeam = () => useContext(TeamContext)

// "Ming", or "Unknown" for an id that is not on the team
export const memberName = (members, id) => members.find((m) => m.id === id)?.name ?? 'Unknown'
