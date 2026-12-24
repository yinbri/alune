import { z } from 'zod'

const n = z.number().nonnegative()
/** Numbers used by calculations. They live in knowledge/rules.json so a patch can change them without new code. */
export const rulesSchema = z.object({
  patch: z.string(),
  killGold: z.object({ base: n, perLevel: n, growsFromLevel: n, max: n, firstBlood: n, assistShare: n, floor: n }),
  bounty: z.object({ goldPerPointKills: n.positive(), goldPerPointFarm: n.positive(), unpaid: n, capPerDeath: n, devaluePer: n.positive(), recoverPerFarm: n.positive(), recoverPerKills: n.positive() }),
  goldPerCreep: n,
  timers: z.object({
    dragon: z.object({ first: n, respawn: n, forSoul: n }), elder: z.object({ respawn: n }), baron: z.object({ first: n, respawn: n }),
    grubs: z.object({ first: n, leaves: n }), herald: z.object({ first: n, leaves: n }), inhibitor: z.object({ respawn: n }),
  }),
})
export type Rules = z.infer<typeof rulesSchema>
