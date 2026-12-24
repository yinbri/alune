import { createHash } from 'node:crypto'
import { z } from 'zod'
import type { Rank } from '../../shared/types'
import type { fetchOpgg } from '../data/opgg'
import type { SavedGame } from './profile'

export interface Link { name: string; tag: string; region: string }
type Call = typeof fetchOpgg

const n = z.number().nullish().transform((v) => v ?? 0)
const profileSchema = z.object({ data: z.object({ summoner: z.object({
  puuid: z.string().min(1), game_name: z.string(), tagline: z.string(), level: n, profile_image_url: z.string().nullish(), updated_at: z.string().nullish(),
  league_stats: z.array(z.object({ game_type: z.string(), win: n, lose: n, tier_info: z.object({ tier: z.string().nullish(), division: z.number().nullish(), lp: n }) })).nullish(),
}) }) })
const listSchema = z.object({ data: z.object({ game_history: z.array(z.object({
  id: z.string(), created_at: z.string(), game_type: z.string().nullish(), participants: z.array(z.object({ champion_id: z.number(), stats: z.object({ kill: n, death: n, assist: n }) })),
})).nullish() }).nullish() })
const detailSchema = z.object({ data: z.object({ game_detail: z.object({
  created_at: z.string(), game_length_second: z.number(), game_type: z.string().nullish(),
  teams: z.array(z.object({
    key: z.string(), game_stat: z.object({ dragon_kill: n, baron_kill: n, tower_kill: n }),
    participants: z.array(z.object({
      is_target: z.boolean().nullish(), champion_id: z.number(), items: z.array(z.number()).nullish(),
      stats: z.object({ champion_level: n, total_damage_dealt_to_champions: n, kill: n, death: n, assist: n, minion_kill: n, neutral_minion_kill: n, gold_earned: n, result: z.string().nullish() }),
    })),
  })),
}) }) })

const QUEUES: Record<string, [string, number]> = { SOLORANKED: ['Ranked Solo/Duo', 420], FLEXRANKED: ['Ranked Flex', 440], NORMAL: ['Normal', 400], ARAM: ['ARAM', 450] }
const queue = (type?: string | null): [string, number] => QUEUES[type ?? ''] ?? [type ? type.toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) : 'Other mode', 0]
const DIVISION = ['', 'I', 'II', 'III', 'IV']

/** Riot's own IDs are positive, so these never collide with games from the League client. */
const gameId = (id: string) => -parseInt(createHash('sha1').update(id).digest('hex').slice(0, 12), 16)
export interface Listed { id: number; key: string; createdAt: string; champion: number; kills: number; deaths: number; assists: number }

export async function lookUp(call: Call, { name, tag, region }: Link) {
  const { data: { summoner: s } } = profileSchema.parse(await call('lol_get_summoner_profile', {
    game_name: name, tag_line: tag, region,
    desired_output_fields: ['data.summoner.{puuid,game_name,tagline,level,profile_image_url,updated_at}', 'data.summoner.league_stats[].{game_type,win,lose}', 'data.summoner.league_stats[].tier_info.{tier,division,lp}'],
  }))
  const ranks: Rank[] = [['SOLORANKED', 'Solo/Duo'], ['FLEXRANKED', 'Flex']].flatMap(([type, label]) => {
    const l = s.league_stats?.find((x) => x.game_type === type)
    return l?.tier_info.tier ? [{ queue: label!, tier: l.tier_info.tier, division: DIVISION[l.tier_info.division ?? 0] ?? '', lp: l.tier_info.lp, wins: l.win, losses: l.lose }] : []
  })
  return { puuid: s.puuid, name: s.game_name, tag: s.tagline, level: s.level, icon: Number(/profileIcon(\d+)/.exec(s.profile_image_url ?? '')?.[1] ?? 0), ranks, at: Date.parse(s.updated_at ?? '') || 0 }
}

/** The latest games OP.GG has collected, newest first. It can be missing some. */
export async function listGames(call: Call, { name, tag, region }: Link): Promise<Listed[]> {
  const answer = listSchema.parse(await call('lol_list_summoner_matches', { game_name: name, tag_line: tag, region, limit: 20, desired_output_fields: ['data.game_history'] }))
  return (answer.data?.game_history ?? []).flatMap((g) => {
    const you = g.participants[0]
    return you && !/CUSTOM|PRACTICE|TUTORIAL/.test(g.game_type ?? '') ? [{ id: gameId(g.id), key: g.id, createdAt: g.created_at, champion: you.champion_id, kills: you.stats.kill, deaths: you.stats.death, assists: you.stats.assist }] : []
  })
}

/** One finished game. Asks for no other player's name. Null when OP.GG can't tell which player is you. */
export async function getGame(call: Call, { name, tag, region }: Link, g: Listed): Promise<SavedGame | null> {
  const t = 'data.game_detail.teams[]'
  const { data: { game_detail: d } } = detailSchema.parse(await call('lol_get_summoner_game_detail', {
    region, game_id: g.key, created_at: g.createdAt, focus_riot_id: `${name}#${tag}`,
    desired_output_fields: [
      'data.game_detail.{created_at,game_length_second,game_type}', `${t}.key`, `${t}.game_stat.{dragon_kill,baron_kill,tower_kill}`, `${t}.participants[].{is_target,champion_id,items[]}`,
      `${t}.participants[].stats.{champion_level,total_damage_dealt_to_champions,kill,death,assist,minion_kill,neutral_minion_kill,gold_earned,result}`,
    ],
  }))
  if (!d.teams.some((x) => x.participants.some((p) => p.is_target))) return null
  const [label, queueId] = queue(d.game_type)
  const side = (key: string) => (key === 'BLUE' ? 100 : 200)
  return {
    id: g.id, playedAt: Date.parse(d.created_at), duration: d.game_length_second, patch: '', queue: label, queueId,
    remake: d.teams.some((x) => x.participants.some((p) => p.stats.result !== 'WIN' && p.stats.result !== 'LOSE')),
    players: d.teams.flatMap((x) => x.participants.map(({ stats: s, ...p }) => ({
      you: !!p.is_target, team: side(x.key), champion: p.champion_id, win: s.result === 'WIN', level: s.champion_level, kills: s.kill, deaths: s.death, assists: s.assist,
      cs: s.minion_kill + s.neutral_minion_kill, gold: s.gold_earned, damage: s.total_damage_dealt_to_champions, vision: null, items: (p.items ?? []).filter((i) => i > 0),
    }))),
    teams: d.teams.map((x) => ({ team: side(x.key), dragons: x.game_stat.dragon_kill, barons: x.game_stat.baron_kill, turrets: x.game_stat.tower_kill })),
  }
}
