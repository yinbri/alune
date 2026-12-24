import { z } from 'zod'

const named = z.object({ displayName: z.string() })
/** Extra detail that League may leave out. Anything missing or odd is dropped, so it can never stop the rest from being read. */
const extra = <T extends z.ZodType>(t: T) => t.optional().catch(undefined)
const n = z.number().default(0)
const stats = z.object({
  currentHealth: z.number(), maxHealth: z.number(), resourceType: z.string().default(''), resourceValue: n, resourceMax: n, attackDamage: n, abilityPower: n, armor: n, magicResist: n,
  attackSpeed: n, abilityHaste: n, critChance: n, moveSpeed: n, physicalLethality: n, magicPenetrationFlat: n, lifeSteal: n, omnivamp: n, tenacity: n,
})
const ability = extra(z.object({ abilityLevel: z.number() }))
const player = z.object({
  championName: z.string(), team: z.enum(['ORDER', 'CHAOS']), level: z.number(), isDead: z.boolean(), respawnTimer: z.number(), position: z.string().default(''),
  riotId: z.string().optional(), riotIdGameName: z.string().optional(), summonerName: z.string().optional(),
  items: z.array(z.object({ itemID: z.number(), displayName: z.string(), count: z.number(), price: z.number().default(0) })),
  scores: z.object({ kills: z.number(), deaths: z.number(), assists: z.number(), creepScore: z.number(), wardScore: z.number() }),
  runes: extra(z.object({ keystone: named, secondaryRuneTree: named })),
  summonerSpells: extra(z.object({ summonerSpellOne: named, summonerSpellTwo: named })),
})
const event = z.object({
  EventName: z.string(), EventTime: z.number(), KillerName: z.string().optional(), VictimName: z.string().optional(), Assisters: z.array(z.string()).optional(),
  DragonType: z.string().optional(), TurretKilled: z.string().optional(), InhibKilled: z.string().optional(), InhibRespawned: z.string().optional(),
  Stolen: extra(z.string()), AcingTeam: extra(z.string()),
})
/** The parts of Riot's live game data this app uses. Unknown fields are ignored. */
export const snapshotSchema = z.object({
  activePlayer: z.object({
    currentGold: z.number(), level: z.number(), riotId: z.string().optional(), riotIdGameName: z.string().optional(), summonerName: z.string().optional(),
    championStats: extra(stats), abilities: extra(z.object({ Q: ability, W: ability, E: ability, R: ability })),
    fullRunes: extra(z.object({ generalRunes: z.array(named) })),
  }),
  allPlayers: z.array(player),
  events: z.object({ Events: z.array(event) }),
  gameData: z.object({ gameMode: z.string(), gameTime: z.number() }),
})
export type Stats = z.infer<typeof stats>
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
