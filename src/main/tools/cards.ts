import { type BuildCard, type Card, type ChampionPage, type ChampionRow, type ChampionsCard, type DeepStats, type Icon, type ItemsCard, type ItemSet, type LadderGame, type MatchupCard, type Picked, type RankGroup, type Rate, type Region, type Role, ROLES, type Pictures, type RuneIds, type RunePage, type RuneSetup, type TierListCard } from '../../shared/types'
import { type DataDragon, shard, SHARD_ROWS } from '../data/ddragon'
import type { Guide, LaneRow, Opgg, OpggRunes, OpggSet } from '../data/opgg'
import { publicPatch } from '../knowledge'

const RANK: Record<RankGroup, string> = {
  emerald_plus: 'Emerald and above', all: 'all ranks', challenger: 'Challenger', grandmaster: 'Grandmaster', master_plus: 'Master and above', master: 'Master', diamond_plus: 'Diamond and above', diamond: 'Diamond',
  emerald: 'Emerald', platinum_plus: 'Platinum and above', platinum: 'Platinum', gold_plus: 'Gold and above', gold: 'Gold', silver: 'Silver', bronze: 'Bronze', iron: 'Iron',
}
/** How many of a champion's most common lanes are added together for its tables. */
const LANES = 8
const source = (rank: RankGroup) => `OP.GG, ranked, ${RANK[rank]}`
const rate = (s: { play: number; win: number }): Rate => ({ winRate: s.play ? s.win / s.play : 0, games: s.play })

interface Counted { play: number; win: number; pick_rate?: number | null }
/**
 * Adds the same table from several matchups into one. Each matchup only lists its top choices,
 * so the games behind a table are worked out from its first row's pick rate.
 */
export function merge<T extends Counted>(lists: (T[] | null | undefined)[], key: (t: T) => string): { rows: (T & { pick_rate: number })[]; games: number } {
  const all = new Map<string, T>()
  let games = 0
  for (const list of lists) {
    const top = list?.find((x) => x.play > 0 && x.pick_rate)
    if (!list || !top) continue
    games += top.play / top.pick_rate!
    for (const x of list) {
      const had = all.get(key(x))
      all.set(key(x), had ? { ...had, play: had.play + x.play, win: had.win + x.win } : x)
    }
  }
  return { rows: [...all.values()].map((x) => ({ ...x, pick_rate: games ? Math.min(1, x.play / games) : 0 })).sort((a, b) => b.play - a.play), games: Math.round(games) }
}
const picked = (s: { play: number; win: number; pick_rate: number }): Picked => ({ ...rate(s), pickRate: s.pick_rate })

/** Builds every stats card from real data. The AI only chooses which card and for whom. */
const runeIds = (r: { primary_page_id?: number | null; secondary_page_id?: number | null; primary_rune_ids?: number[] | null; secondary_rune_ids?: number[] | null; stat_mod_ids?: number[] | null }): RuneIds | null =>
  (r.primary_page_id && r.secondary_page_id && r.stat_mod_ids?.length === 3 ? { primary: r.primary_page_id, secondary: r.secondary_page_id, runes: [...(r.primary_rune_ids ?? []), ...(r.secondary_rune_ids ?? [])], shards: r.stat_mod_ids } : null)

export class Cards {
  constructor(private dd: DataDragon, private opgg: Opgg) {}

  async meta(from = source('emerald_plus')) { return { patch: publicPatch(await this.dd.patch()), source: from } }
  private async set(s: OpggSet): Promise<ItemSet> {
    const items = await Promise.all(s.ids.map((id, i): Promise<Icon> => this.dd.itemIcon(id, s.ids_names[i] ?? 'Unknown item')))
    return { items, winRate: s.play ? s.win / s.play : 0, games: s.play, pickRate: s.pick_rate }
  }
  private sets(list: OpggSet[] | null | undefined, n: number) { return Promise.all((list ?? []).slice(0, n).map((s) => this.set(s))) }
  private async laneRow(r: LaneRow) {
    const icon = await this.dd.championIcon(await this.dd.champion(r.champion))
    return { ...icon, winRate: r.play ? r.win / r.play : 0, games: r.play, pickRate: r.pick_rate, banRate: r.ban_rate, tier: r.tier, ...(r.kda && { kda: r.kda }), ...(r.rank_prev_patch && { moved: r.rank_prev_patch - r.rank }) }
  }

  private async icons<T extends Rate>(list: (T & { key: number })[]): Promise<(Icon & T)[]> {
    const all = await this.dd.champions()
    return (await Promise.all(list.map(async ({ key, ...rest }) => { const c = all.find((x) => x.key === key); return c ? [{ ...(await this.dd.championIcon(c)), ...rest } as unknown as Icon & T] : [] }))).flat()
  }
  private async runePage(r: { primary_page_id?: number | null; secondary_page_id?: number | null; primary_rune_ids?: number[] | null; secondary_rune_ids?: number[] | null; stat_mod_ids?: number[] | null }): Promise<RunePage | null> {
    const all = await this.dd.runeTrees().catch(() => [])
    const on = new Set([...(r.primary_rune_ids ?? []), ...(r.secondary_rune_ids ?? [])])
    const trees = [r.primary_page_id, r.secondary_page_id].flatMap((id, i) => all.filter((t) => t.id === id).map((t) => ({
      name: t.name, icon: t.icon, rows: t.slots.slice(i).map((row) => row.map((x) => ({ name: x.name, icon: x.icon, on: on.has(x.id) }))),
    })))
    const mods = r.stat_mod_ids ?? []
    return trees.length === 2 ? { trees, shards: mods.length === 3 ? SHARD_ROWS.map((row, i) => row.map((id) => ({ ...shard(id), on: mods[i] === id }))) : [] } : null
  }

  async matchup(champion: string, opponent: string, role: Role): Promise<MatchupCard> {
    const [you, enemy] = await Promise.all([this.dd.champion(champion), this.dd.champion(opponent)])
    const [guide, lane, youIcon, enemyIcon, meta] = await Promise.all([this.opgg.matchup(you, enemy, role), this.opgg.lane(role), this.dd.championIcon(you), this.dd.championIcon(enemy), this.meta()])
    const versus = guide.counters.find((c) => c.champion_id === enemy.key)
    const own = lane.find((r) => r.champion === you.name)
    return {
      type: 'matchup', role, ...meta, enemy: enemyIcon,
      you: { ...youIcon, winRate: own?.play ? own.win / own.play : 0, games: own?.play ?? 0 },
      headToHead: versus?.play ? { winRate: versus.win / versus.play, games: versus.play } : null,
      tip: guide.opponent_champion_tip || null,
      builds: await this.sets(guide.core_items, 3),
    }
  }

  async champions(names: string[], role: Role): Promise<ChampionsCard> {
    const [champs, lane, meta] = await Promise.all([Promise.all(names.map((n) => this.dd.champion(n))), this.opgg.lane(role), this.meta()])
    const rows = champs.map((c) => {
      const row = lane.find((r) => r.champion === c.name)
      if (!row) throw new Error(`OP.GG has no ${role} data for ${c.name}. Try their usual role.`)
      return this.laneRow(row)
    })
    return { type: 'champions', role, ...meta, rows: await Promise.all(rows) }
  }

  async build(champion: string, role: Role, opponent?: string, rank: RankGroup = 'emerald_plus'): Promise<BuildCard> {
    const you = await this.dd.champion(champion)
    const enemy = opponent ? await this.dd.champion(opponent) : null
    const [a, g, icon, against, meta] = await Promise.all([
      this.opgg.analysis(you, role, rank), enemy ? this.opgg.matchup(you, enemy, role) : null,
      this.dd.championIcon(you), enemy ? this.dd.championIcon(enemy) : null, this.meta(source(rank)),
    ])
    const path = a.skills ?? g?.skills?.[0]
    const spells = a.summoner_spells ?? g?.summoner_spells?.[0]
    const r = g?.runes[0] ?? a.runes
    const one = async (s?: OpggSet | null) => (s ? this.set(s) : null)
    return {
      type: 'build', role, ...meta, champion: icon, against,
      runes: r ? { primary: r.primary_page_name, secondary: r.secondary_page_name, names: [...r.primary_rune_names, ...r.secondary_rune_names], winRate: r.play ? r.win / r.play : 0, games: r.play, page: await this.runePage(r), ids: runeIds(r) } : null,
      skillPath: path ? { order: path.order, ...rate(path) } : null,
      spells: spells ? { icons: await this.dd.summonerSpells(spells.ids), ...rate(spells) } : null,
      skillOrder: a.skill_masteries?.ids ?? g?.skill_masteries[0]?.ids ?? [],
      starter: await one(a.starter_items),
      boots: await one(g?.boots[0] ?? a.boots),
      core: g ? await this.sets(g.core_items, 3) : await this.sets(a.core_items ? [a.core_items] : [], 1),
      later: (await Promise.all(([['4th item', a.fourth_items], ['5th item', a.fifth_items], ['6th item', a.sixth_items]] as const)
        .map(async ([slot, s]) => ({ slot, options: await this.sets(s, 3) })))).filter((l) => l.options.length),
    }
  }

  async items(names: string[], arena = false): Promise<ItemsCard> {
    const items = await Promise.all(names.map((n) => this.dd.item(n, arena)))
    return {
      type: 'items', ...(await this.meta(arena ? 'Riot Data Dragon, Arena' : 'Riot Data Dragon')),
      items: await Promise.all(items.map(async (i) => ({ ...(await this.dd.itemIcon(i.id, i.name)), gold: i.gold, stats: i.stats, effects: i.effects }))),
    }
  }

  async tierList(role: Role, limit = 12): Promise<TierListCard> {
    const rows = (await this.opgg.lane(role)).slice(0, limit)
    return { type: 'tierlist', role, ...(await this.meta()), rows: await Promise.all(rows.map((r) => this.laneRow(r))) }
  }

  private lanes() { return Promise.all(ROLES.map(async (role) => ({ role, rows: await this.opgg.lane(role).catch((): LaneRow[] => []) }))) }

  /** Every champion, item, ability, rune and summoner spell picture, by name. The newer kinds are left out if they can't be fetched. */
  async pictures(): Promise<Pictures> {
    const [champions, items] = await Promise.all([this.dd.champions(), this.dd.items()])
    const by = (list: Icon[]) => Object.fromEntries(list.map((i) => [i.name.toLowerCase(), i]))
    const [abilities, trees, spells] = await Promise.all([this.dd.allKits().catch(() => undefined), this.dd.runeTrees().catch(() => undefined), this.dd.allSummonerSpells().catch(() => undefined)])
    const runes = trees?.flatMap((t) => [{ name: t.name, icon: t.icon }, ...t.slots.flat().map((r) => ({ name: r.name, icon: r.icon }))])
    return {
      champions: by(await Promise.all(champions.map((c) => this.dd.championIcon(c)))), items: by(await Promise.all(items.map((i) => this.dd.itemIcon(i.id, i.name)))),
      ...(abilities && { abilities }), ...(runes && { runes: by(runes) }), ...(spells && { spells: by(spells) }),
    }
  }

  async championList(): Promise<ChampionRow[]> {
    const [all, lanes] = await Promise.all([this.dd.champions(), this.lanes()])
    return (await Promise.all(all.map(async (c) => ({ ...(await this.dd.championIcon(c)), roles: rolesOf(c.name, lanes) })))).sort((a, b) => a.name.localeCompare(b.name))
  }

  async championPage(champion: string, wanted?: Role, rank: RankGroup = 'emerald_plus'): Promise<ChampionPage> {
    const c = await this.dd.champion(champion)
    const lanes = await this.lanes()
    const roles = rolesOf(c.name, lanes)
    const role = wanted ?? roles[0] ?? 'mid'
    const rows = lanes.find((l) => l.role === role)!.rows
    // OP.GG sends the whole matchup list and the trends along with any one matchup.
    const common = [...rows].sort((a, b) => b.play - a.play).find((r) => r.champion !== c.name)
    const [icon, build, a, abilities, guide] = await Promise.all([
      this.dd.championIcon(c), this.build(c.name, role, undefined, rank), this.opgg.analysis(c, role, rank), this.dd.kit(c),
      common ? this.dd.champion(common.champion).then((e) => this.opgg.matchup(c, e, role)).catch(() => null) : null,
    ])
    const at = a.summary?.positions?.find((p) => p.name.toLowerCase() === role)
    const sums = (at?.roles ?? []).reduce((s, x) => ({ play: s.play + x.stats.play, win: s.win + x.stats.win }), { play: 0, win: 0 })
    const { win = [], pick = [], ban = [] } = guide?.trends ?? {}
    const now = await this.dd.patch()
    const latest = (list: typeof win) => (rank === 'emerald_plus' ? list?.find((t) => t.version === now)?.rate : undefined)
    const lengths = [...(guide?.game_lengths ?? [])].sort((x, y) => x.game_length - y.game_length)
    const own = rows.find((r) => r.champion === c.name)
    const laneWinRate = own?.play ? own.win / own.play : null
    const everyone = await this.dd.champions()
    // What each opponent wins in this role against everybody.
    const usual = new Map(rows.flatMap((r) => { const who = everyone.find((x) => x.name === r.champion); return who && r.play ? [[who.key, r.win / r.play] as const] : [] }))
    const split = (a.summary?.positions ?? []).flatMap((p) => { const r = ROLES.find((x) => x === p.name.toLowerCase()); if (!r || !p.stats.role_rate) return []
      // Exact counts where there are any: the tier list in Emerald +, else this rank's own games.
      const listed = rank === 'emerald_plus' ? lanes.find((l) => l.role === r)?.rows.find((x) => x.champion === c.name) : undefined
      const sum = (p.roles ?? []).reduce((s, x) => ({ play: s.play + x.stats.play, win: s.win + x.stats.win }), { play: 0, win: 0 })
      return [{ role: r, share: p.stats.role_rate, winRate: listed?.play ? listed.win / listed.play : sum.play ? sum.win / sum.play : p.stats.win_rate }]
    })
    return {
      champion: icon, role, roles, build, abilities, rank, laneWinRate, split: split.sort((x, y) => y.share - x.share),
      // The feed rounds most rates to whole percents, so exact counts are used where it has them.
      stats: at?.stats.play ? {
        winRate: rank === 'emerald_plus' && own?.play ? own.win / own.play : sums.play ? sums.win / sums.play : at.stats.win_rate, games: at.stats.play,
        pickRate: latest(pick) ?? at.stats.pick_rate, banRate: latest(ban) ?? at.stats.ban_rate ?? 0, kda: at.stats.kda ?? 0,
      } : null,
      place: own ? { tier: own.tier, rank: rows.indexOf(own) + 1, of: rows.length, moved: own.rank_prev_patch ? own.rank_prev_patch - own.rank : 0 } : null,
      matchups: await this.icons((guide?.counters ?? []).filter((x) => x.play).sort((x, y) => y.play - x.play).map((x) => {
        const theirs = usual.get(x.champion_id)
        const delta = theirs === undefined ? undefined : x.win / x.play - (1 - theirs)
        return { key: x.champion_id, ...rate(x), ...(delta !== undefined && { delta, ...(laneWinRate !== null && { normal: delta - (laneWinRate - 0.5) }) }) }
      })),
      lengths: lengths.map((l, i) => ({ from: l.game_length, to: lengths[i + 1]?.game_length ?? null, winRate: l.rate })),
      trends: (win ?? []).flatMap((t) => {
        const [p, b] = [pick, ban].map((list) => list?.find((x) => x.version === t.version)?.rate)
        return p === undefined || b === undefined ? [] : [{ patch: publicPatch(t.version), win: t.rate, pick: p, ban: b }]
      }).reverse(),
    }
  }

  /** Spells, skills, items by slot and runes, with how often each is taken and how it does. */
  async deep(champion: string, role: Role, opponent?: string): Promise<DeepStats> {
    const c = await this.dd.champion(champion)
    const everyone = await this.dd.champions()
    let guides: Guide[], against: string[]
    if (opponent) {
      const e = await this.dd.champion(opponent)
      guides = [await this.opgg.matchup(c, e, role)]
      against = [e.name]
    } else {
      const common = [...(await this.opgg.lane(role))].sort((a, b) => b.play - a.play).find((r) => r.champion !== c.name)
      if (!common) throw new Error(`OP.GG has no ${role} data for ${c.name}.`)
      const first = await this.opgg.matchup(c, await this.dd.champion(common.champion), role)
      const foes = [...first.counters].sort((a, b) => b.play - a.play).slice(0, LANES).flatMap((x) => everyone.filter((e) => e.key === x.champion_id))
      const got = await Promise.all(foes.map((e) => this.opgg.matchup(c, e, role).then((g) => ({ g, e }), () => null)))
      const ok = got.filter((x) => x !== null)
      guides = ok.length ? ok.map((x) => x.g) : [first]
      against = ok.length ? ok.map((x) => x.e.name) : [common.champion]
    }
    const ids = (s: { ids: number[] }) => s.ids.join()
    const at = (which: 'single_items' | 'combination_items', depth: number) => merge(guides.map((g) => g[which]?.find((d) => d.depth === depth)?.items), ids)
    const sets = (rows: (OpggSet & { pick_rate: number })[], n: number) => Promise.all(rows.slice(0, n).map((s) => this.set(s)))
    const first = at('single_items', 1)
    const slots = await Promise.all([first, ...[2, 3, 4, 5].map((d) => at('single_items', d))].map((s) => sets(s.rows, 10)))
    const paths = await Promise.all([1, 2].map((d) => sets(at('combination_items', d).rows, 8)))
    const spells = merge(guides.map((g) => g.summoner_spells?.map((s) => ({ ...s, ids: [...s.ids].sort((x, y) => x - y) }))), ids).rows.slice(0, 6)
    const skills = merge(guides.map((g) => g.skill_masteries.flatMap((s) => (s.play ? [{ ids: s.ids, play: s.play, win: s.win ?? 0, pick_rate: s.pick_rate }] : []))), (s) => s.ids.join()).rows.slice(0, 6)
    // A build's pick rate is its share of one keystone's games, so it's scaled by the keystone's own share.
    const builds = merge(guides.map((g) => (g.rune_pages?.length ? g.rune_pages.flatMap((p) => p.builds.map((b) => ({ ...b, pick_rate: (b.pick_rate ?? 0) * p.pick_rate }))) : g.runes)),
      (r: OpggRunes) => [...(r.primary_rune_ids ?? r.primary_rune_names), ...(r.secondary_rune_ids ?? r.secondary_rune_names), ...(r.stat_mod_ids ?? [])].join()).rows.slice(0, 12)
    const trees = await this.dd.runeTrees().catch(() => [])
    const runes = (which: 'primary_page' | 'secondary_page' | 'stat_mod_one' | 'stat_mod_two' | 'stat_mod_three') => new Map(merge(guides.map((g) => g.single_runes?.[which]?.runes), (r) => String(r.id)).rows.map((r) => [r.id, picked(r)]))
    const [main, second] = [runes('primary_page'), runes('secondary_page')]
    const tree = (from: typeof main, skip: number) => trees.map((t) => ({ name: t.name, icon: t.icon, rows: t.slots.slice(skip).map((row) => row.map((x) => ({ name: x.name, icon: x.icon, ...from.get(x.id) }))) }))
    const mods = [runes('stat_mod_one'), runes('stat_mod_two'), runes('stat_mod_three')]
    const pages = await Promise.all(builds.map(async (r): Promise<RuneSetup> => {
      const key = trees.flatMap((t) => t.slots[0] ?? []).find((x) => x.id === r.primary_rune_ids?.[0])
      return { ...picked(r), primary: r.primary_page_name, secondary: r.secondary_page_name, names: [...r.primary_rune_names, ...r.secondary_rune_names], keystone: key ? { name: key.name, icon: key.icon } : null, page: await this.runePage(r), ids: runeIds(r) }
    }))
    return {
      ...(await this.meta()), champion: await this.dd.championIcon(c), role, against, single: !!opponent, games: first.games,
      spells: await Promise.all(spells.map(async (s) => ({ ...picked(s), icons: await this.dd.summonerSpells(s.ids) }))),
      skills: skills.map((s) => ({ ...picked(s), order: s.ids })),
      starters: await sets(merge(guides.map((g) => g.starter_items), ids).rows, 6), boots: await sets(merge(guides.map((g) => g.boots), ids).rows, 6),
      slots: slots.filter((s) => s.length), paths: paths.filter((s) => s.length), pages,
      grid: trees.length && main.size ? { primary: tree(main, 0), secondary: tree(second, 1), shards: SHARD_ROWS.map((row, i) => row.map((id) => ({ ...shard(id), ...mods[i]!.get(id) }))) } : null,
    }
  }

  /** Recent ranked games on a champion by the players who play it most, newest first. */
  async ladderGames(champion: string, region: Region): Promise<LadderGame[]> {
    const c = await this.dd.champion(champion)
    const [players, trees] = await Promise.all([this.opgg.ladder(c, region), this.dd.runeTrees().catch(() => [])])
    const keystones = trees.flatMap((t) => t.slots[0] ?? [])
    const lists = await Promise.all(players.slice(0, 8).map((p) => this.opgg.history(p.name, p.tag, region).then((games) => ({ p, games }), () => ({ p, games: [] }))))
    const games = lists.flatMap(({ p, games }) => games.flatMap((g) => {
      const me = g.participants[0]
      return me && me.champion_id === c.key && g.game_type === 'SOLORANKED' && /^(WIN|LOSE)$/.test(me.stats.result ?? '') ? [{ p, g, me }] : []
    })).sort((a, b) => Date.parse(b.g.created_at) - Date.parse(a.g.created_at)).slice(0, 24)
    return Promise.all(games.map(async ({ p, g, me }) => {
      const rune = keystones.find((k) => k.id === me.rune?.primary_rune_id)
      return {
        player: p.name, tier: p.tier, lp: p.lp, playedAt: Date.parse(g.created_at), won: me.stats.result === 'WIN', role: ROLES.find((r) => r === me.position?.toLowerCase()) ?? null,
        kills: me.stats.kill, deaths: me.stats.death, assists: me.stats.assist, keystone: rune ? { name: rune.name, icon: rune.icon } : null,
        spells: await this.dd.summonerSpells(me.spells ?? []),
        items: await Promise.all((me.items ?? []).flatMap((id, i) => (id ? [this.dd.itemIcon(id, me.items_names?.[i] ?? 'Item')] : []))),
      }
    }))
  }

  async counterPicks(champion: string, role: Role) {
    const list = await this.opgg.weakAgainst(await this.dd.champion(champion), role)
    return this.icons(list.map((x) => ({ key: x.champion_id, winRate: x.my_win_rate, games: x.play })))
  }
  async teammates(champion: string, role: Role, other: Role) {
    const list = await this.opgg.teammates(await this.dd.champion(champion), role, other)
    return this.icons(list.filter((x) => x.play).sort((x, y) => y.play - x.play).map((x) => ({ key: x.synergy_champion_id, ...rate(x) })))
  }
}

/** Roles a champion is really played in, most common first. Rare picks under a tenth of their games are left out. */
export function rolesOf(name: string, lanes: { role: Role; rows: LaneRow[] }[]): Role[] {
  const played = lanes.map((l) => ({ role: l.role, games: l.rows.find((r) => r.champion === name)?.play ?? 0 }))
  const all = played.reduce((a, p) => a + p.games, 0)
  return played.filter((p) => p.games > 0 && p.games >= all / 10).sort((a, b) => b.games - a.games).map((p) => p.role)
}

const pct = (n: number) => `${(n * 100).toFixed(1)}%`
/** What the AI is told about a card: the same numbers the user sees, without image links. */
export function describe(card: Card): string {
  return JSON.stringify(card, (k, v) => (k === 'icon' || k === 'page' || k === 'ids' ? undefined : /Rate$/.test(k) && typeof v === 'number' ? pct(v) : v))
}
