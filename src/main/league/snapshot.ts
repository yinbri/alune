import { z } from 'zod'

const player = z.object({
  championName: z.string(), team: z.enum(['ORDER', 'CHAOS']), level: z.number(), isDead: z.boolean(), respawnTimer: z.number(), position: z.string().default(''),
  riotId: z.string().optional(), riotIdGameName: z.string().optional(), summonerName: z.string().optional(),
  items: z.array(z.object({ itemID: z.number(), displayName: z.string(), count: z.number(), price: z.number().default(0) })),
  scores: z.object({ kills: z.number(), deaths: z.number(), assists: z.number(), creepScore: z.number(), wardScore: z.number() }),
})
const event = z.object({
  EventName: z.string(), EventTime: z.number(), KillerName: z.string().optional(), VictimName: z.string().optional(), Assisters: z.array(z.string()).optional(),
  DragonType: z.string().optional(), TurretKilled: z.string().optional(), InhibKilled: z.string().optional(),
})
/** The parts of Riot's live game data this app uses. Unknown fields are ignored. */
export const snapshotSchema = z.object({
  activePlayer: z.object({ currentGold: z.number(), level: z.number(), riotId: z.string().optional(), riotIdGameName: z.string().optional(), summonerName: z.string().optional() }),
  allPlayers: z.array(player),
  events: z.object({ Events: z.array(event) }),
  gameData: z.object({ gameMode: z.string(), gameTime: z.number() }),
})
export type Snapshot = z.infer<typeof snapshotSchema>
export type LivePlayer = Snapshot['allPlayers'][number]
export type LiveEvent = Snapshot['events']['Events'][number]

type Named = Pick<LivePlayer, 'riotId' | 'riotIdGameName' | 'summonerName'>
/** Riot uses full Riot IDs in some places and short names in others, so compare all of them. */
export const namesOf = (p: Named): Set<string> =>
  new Set([p.riotId, p.riotIdGameName, p.summonerName, p.riotId?.split('#')[0], p.summonerName?.split('#')[0]].filter((x): x is string => !!x))

export function findYou(s: Snapshot): LivePlayer | undefined {
  const { riotId, summonerName } = s.activePlayer
  // Prefer the full ID: two players can share a short name.
  const exact = s.allPlayers.find((p) => (riotId && p.riotId === riotId) || (summonerName?.includes('#') && p.summonerName === summonerName))
  const mine = namesOf(s.activePlayer)
  return exact ?? s.allPlayers.find((p) => [...namesOf(p)].some((n) => mine.has(n)))
}
