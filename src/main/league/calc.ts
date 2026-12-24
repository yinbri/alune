import type { Objective, Worth } from '../../shared/types'
import type { Rules } from './rules'
import { type LiveEvent, type LivePlayer, namesOf } from './snapshot'

export function baseKillGold(level: number, r: Rules): number {
  const k = r.killGold
  return Math.min(k.max, k.base + Math.max(0, level - k.growsFromLevel + 1) * k.perLevel)
}

/**
 * Estimates what killing a player pays. Riot's data has no bounty value, so
 * this replays their kills, assists and deaths and spreads farm evenly over
 * time. The low end assumes the bounty is held back, which happens when their
 * team isn't ahead. Riot doesn't publish that threshold.
 */
export function estimateWorth(p: LivePlayer, players: LivePlayer[], events: LiveEvent[], gameTime: number, teamLead: number, r: Rules): Worth {
  const byName = new Map(players.flatMap((x) => [...namesOf(x)].map((n) => [n, x] as const)))
  const mine = namesOf(p)
  const levelAt = (x: LivePlayer, t: number) => (gameTime > 0 ? Math.max(1, Math.round(1 + (x.level - 1) * (t / gameTime))) : 1)
  const farmPerSecond = gameTime > 0 ? (p.scores.creepScore * r.goldPerCreep) / gameTime : 0
  let bounty = 0
  let lost = 0
  let last = 0
  const earn = (gold: number, perPoint: number, perRecovery: number) => {
    const recovered = Math.min(lost, gold / perRecovery)
    lost -= recovered
    bounty += (gold - recovered * perRecovery) / perPoint
  }
  const farmUntil = (t: number) => { earn(Math.max(0, t - last) * farmPerSecond, r.bounty.goldPerPointFarm, r.bounty.recoverPerFarm); last = t }
  const paid = () => Math.min(r.bounty.capPerDeath, Math.max(0, bounty - r.bounty.unpaid))

  let firstBlood = true
  for (const e of [...events].filter((x) => x.EventName === 'ChampionKill').sort((a, b) => a.EventTime - b.EventTime)) {
    const victim = byName.get(e.VictimName ?? '')
    const killer = byName.get(e.KillerName ?? '')
    const helpers = e.Assisters ?? []
    const base = victim ? baseKillGold(levelAt(victim, e.EventTime), r) : r.killGold.base
    if (mine.has(e.VictimName ?? '')) {
      farmUntil(e.EventTime)
      // Dying to a turret or monster alone pays nobody and changes nothing.
      if (killer || helpers.length) {
        const worth = Math.max(r.killGold.floor, base - lost)
        if (bounty > r.bounty.unpaid) bounty = Math.max(0, bounty - r.bounty.capPerDeath)
        else { bounty = 0; lost = Math.min(base - r.killGold.floor, lost + (worth * (1 + (helpers.length ? r.killGold.assistShare : 0))) / r.bounty.devaluePer) }
      }
    } else if (mine.has(e.KillerName ?? '')) {
      farmUntil(e.EventTime)
      earn(base + (firstBlood ? r.killGold.firstBlood : 0), r.bounty.goldPerPointKills, r.bounty.recoverPerKills)
    } else if (helpers.some((h) => mine.has(h))) {
      farmUntil(e.EventTime)
      earn((base * r.killGold.assistShare) / helpers.length, r.bounty.goldPerPointKills, r.bounty.recoverPerKills)
    }
    if (killer) firstBlood = false
  }
  farmUntil(gameTime)

  const base = Math.max(r.killGold.floor, baseKillGold(p.level, r) - lost)
  const round = (x: number) => Math.round(x / 10) * 10
  return {
    low: round(base), high: round(base + paid()), base: round(base), bounty: round(paid()),
    leaning: paid() === 0 ? 'exact-ish' : teamLead >= 0.05 ? 'high' : teamLead <= 0 ? 'low' : 'unclear',
  }
}

const blueStructure = (name: string) => /T1|TOrder/i.test(name)
export const structureTeam = (name: string): 'ORDER' | 'CHAOS' => (blueStructure(name) ? 'ORDER' : 'CHAOS')

/** Next spawn of each objective, worked out from kills everyone in the game was told about. */
export function objectives(events: LiveEvent[], time: number, r: Rules, teamOf: (name?: string) => 'ORDER' | 'CHAOS' | undefined): Objective[] {
  const t = r.timers
  const of = (n: string) => events.filter((e) => e.EventName === n).sort((a, b) => a.EventTime - b.EventTime)
  const entry = (name: string, at: number, until?: number): Objective => ({ name, at, up: time >= at, ...(until && { until }) })
  const out: Objective[] = []

  const dragons = of('DragonKill')
  const count = { ORDER: 0, CHAOS: 0 }
  let soulAt: number | undefined
  for (const d of dragons) {
    const team = d.DragonType === 'Elder' ? undefined : teamOf(d.KillerName)
    if (team && ++count[team] === t.dragon.forSoul) soulAt ??= d.EventTime
  }
  const lastDragon = dragons.at(-1)?.EventTime
  if (soulAt !== undefined) out.push(entry('Elder Dragon', Math.max(soulAt, lastDragon ?? 0) + t.elder.respawn))
  else out.push(entry('Dragon', lastDragon === undefined ? t.dragon.first : lastDragon + t.dragon.respawn))

  if (time < t.grubs.leaves && of('HordeKill').length < 3) out.push(entry('Voidgrubs', t.grubs.first, t.grubs.leaves))
  if (time < t.herald.leaves && !of('HeraldKill').length) out.push(entry('Rift Herald', t.herald.first, t.herald.leaves))
  const baron = of('BaronKill').at(-1)?.EventTime
  out.push(entry('Baron', baron === undefined ? t.baron.first : baron + t.baron.respawn))
  return out.sort((a, b) => a.at - b.at)
}
