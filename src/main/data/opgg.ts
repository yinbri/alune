import { z } from 'zod'
import type { RankGroup, Role } from '../../shared/types'
import type { Store } from '../store'
import type { Champion, DataDragon } from './ddragon'
import { parseOpgg } from './opgg-format'

const URL = 'https://mcp-api.op.gg/mcp'
const MAX_AGE = 12 * 3_600_000

const set = z.object({ ids: z.array(z.number()), ids_names: z.array(z.string()), play: z.number(), win: z.number(), pick_rate: z.number() })
const ids = z.array(z.number()).nullish()
const runes = z.object({
  primary_page_name: z.string(), primary_rune_names: z.array(z.string()), secondary_page_name: z.string(), secondary_rune_names: z.array(z.string()), play: z.number(), win: z.number(),
  primary_page_id: z.number().nullish(), secondary_page_id: z.number().nullish(), primary_rune_ids: ids, secondary_rune_ids: ids, stat_mod_ids: ids,
})
const path = z.object({ order: z.array(z.string()), play: z.number(), win: z.number() })
const spells = z.object({ ids: z.array(z.number()), play: z.number(), win: z.number() })
const trend = z.array(z.object({ version: z.string(), rate: z.number() })).nullish()
export type OpggSet = z.infer<typeof set>

const guideSchema = z.object({
  data: z.object({
    counters: z.array(z.object({ champion_id: z.number(), champion_name: z.string(), play: z.number(), win: z.number() })),
    core_items: z.array(set), boots: z.array(set), starter_items: z.array(set),
    runes: z.array(runes),
    skill_masteries: z.array(z.object({ ids: z.array(z.string()) })),
    opponent_champion_tip: z.string().nullish(),
    skills: z.array(path).nullish(), summoner_spells: z.array(spells).nullish(),
    // These describe the champion in general, not this one matchup.
    trends: z.object({ win: trend, pick: trend, ban: trend }).nullish(),
    game_lengths: z.array(z.object({ game_length: z.number(), rate: z.number() })).nullish(),
  }),
})
const counter = z.object({ champion_id: z.number(), my_win_rate: z.number(), play: z.number() })
const analysisSchema = z.object({
  data: z.object({
    core_items: set.nullish(), boots: set.nullish(), starter_items: set.nullish(),
    fourth_items: z.array(set).nullish(), fifth_items: z.array(set).nullish(), sixth_items: z.array(set).nullish(),
    runes: runes.nullish(), skill_masteries: z.object({ ids: z.array(z.string()) }).nullish(),
    strong_counters: z.array(counter).nullish(), weak_counters: z.array(counter).nullish(), summoner_spells: spells.nullish(), skills: path.nullish(),
    summary: z.object({ positions: z.array(z.object({
      name: z.string(), stats: z.object({ play: z.number(), win_rate: z.number(), pick_rate: z.number(), ban_rate: z.number().nullish(), kda: z.number().nullish() }),
      roles: z.array(z.object({ stats: z.object({ play: z.number(), win: z.number() }) })).nullish(),
    })).nullish() }).nullish(),
  }),
})
const lane = z.object({ champion: z.string(), play: z.number(), win: z.number(), pick_rate: z.number(), ban_rate: z.number(), tier: z.number(), rank: z.number(), kda: z.number().nullish(), rank_prev_patch: z.number().nullish() })
const weakSchema = z.object({ data: z.object({ weak_counters: z.array(counter).nullish() }) })
const mateSchema = z.object({ data: z.object({ synergies: z.array(z.object({ synergy_champion_id: z.number(), play: z.number(), win: z.number() })).nullish() }) })
const metaSchema = z.object({ data: z.object({ positions: z.record(z.string(), z.array(lane)) }) })
export type LaneRow = z.infer<typeof lane>

export async function fetchOpgg(name: string, args: Record<string, unknown>): Promise<unknown> {
  const res = await fetch(URL, {
    method: 'POST', signal: AbortSignal.timeout(20_000),
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    // user_intent is deliberately left out so OP.GG never sees the question.
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  })
  if (!res.ok) throw new Error(`OP.GG returned ${res.status}`)
  const answer = (await res.json()) as { error?: { message?: string }; result?: { content?: { text?: string }[] } }
  const text = answer.result?.content?.[0]?.text
  // Errors can also come back as JSON-RPC text inside a normal result.
  const error = answer.error ?? (text?.startsWith('{"jsonrpc"') ? (JSON.parse(text) as { error?: { message?: string } }).error : undefined)
  if (!text || error) throw new Error(`OP.GG: ${error?.message ?? 'empty answer'}`)
  return parseOpgg(text)
}

export class Opgg {
  constructor(private store: Store, private dd: DataDragon, private call = fetchOpgg) {}

  private async get<T>(schema: z.ZodType<T>, key: string, name: string, args: Record<string, unknown>): Promise<T> {
    const patch = await this.dd.patch()
    return this.store.cached(`opgg:${patch}:${key}`, MAX_AGE, async () => schema.parse(await this.call(name, args)))
  }
  async matchup(you: Champion, enemy: Champion, role: Role) {
    return (await this.get(guideSchema, `guide2:${you.id}:${enemy.id}:${role}`, 'lol_get_lane_matchup_guide', { position: role, my_champion: you.opgg, opponent_champion: enemy.opgg })).data
  }
  async analysis(c: Champion, role: Role, rank: RankGroup = 'emerald_plus') {
    const items = '{ids[],ids_names[],pick_rate,play,win}'
    return (await this.get(analysisSchema, `analysis3:${c.id}:${role}:${rank}`, 'lol_get_champion_analysis', {
      game_mode: 'ranked', champion: c.opgg, position: role, tier: rank,
      desired_output_fields: [
        ...['core_items', 'boots', 'starter_items', 'fourth_items[]', 'fifth_items[]', 'sixth_items[]'].map((f) => `data.${f}.${items}`),
        'data.runes.{primary_page_id,primary_page_name,primary_rune_ids[],primary_rune_names[],secondary_page_id,secondary_page_name,secondary_rune_ids[],secondary_rune_names[],stat_mod_ids[],play,win}', 'data.skill_masteries.ids[]',
        'data.strong_counters[].{champion_id,my_win_rate,play}', 'data.weak_counters[].{champion_id,my_win_rate,play}', 'data.summoner_spells.{ids[],play,win}', 'data.skills.{order[],play,win}',
        'data.summary.positions[].name', 'data.summary.positions[].stats.{play,win_rate,pick_rate,ban_rate,kda}', 'data.summary.positions[].roles[].stats.{play,win}',
      ],
    })).data
  }
  async weakAgainst(c: Champion, role: Role) {
    return (await this.get(weakSchema, `weak:${c.id}:${role}`, 'lol_get_champion_analysis', {
      game_mode: 'ranked', champion: c.opgg, position: role, desired_output_fields: ['data.weak_counters[].{champion_id,my_win_rate,play}'],
    })).data.weak_counters ?? []
  }
  async teammates(c: Champion, role: Role, other: Role) {
    return (await this.get(mateSchema, `mates:${c.id}:${role}:${other}`, 'lol_get_champion_synergies', {
      champion: c.opgg, my_position: role, synergy_position: other, desired_output_fields: ['data.synergies[].{synergy_champion_id,play,win}'],
    })).data.synergies ?? []
  }
  async lane(role: Role): Promise<LaneRow[]> {
    const meta = await this.get(metaSchema, `lane2:${role}`, 'lol_list_lane_meta_champions', {
      position: role, desired_output_fields: [`data.positions.${role}[].{champion,play,win,pick_rate,ban_rate,tier,rank,kda,rank_prev_patch}`],
    })
    return (meta.data.positions[role] ?? []).sort((a, b) => a.rank - b.rank)
  }
}
