import type { ChampionPage, GameRow, Icon, Profile, RankGroup, Rate, Role } from '../../shared/types'
import type { Cards } from './cards'

/** Something the app looked up, which the AI can lay out however the question needs. */
export interface Facts { name: string; data: Record<string, unknown> }

const LIST = 6
const slug = (...parts: string[]) => parts.join('_').toLowerCase().replace(/[^a-z0-9_]/g, '').replace(/^(\d)/, 'n$1')
const spell = (l: ChampionPage['lengths'][number]) => (l.from === 0 ? `Under ${l.to} min` : l.to ? `${l.from}–${l.to} min` : `${l.from}+ min`)

/** Everything on a champion's page except the build, which has its own card. */
export async function championFacts(cards: Cards, champion: string, role?: Role, rank: RankGroup = 'emerald_plus', against: string[] = []): Promise<Facts> {
  const p = await cards.championPage(champion, role, rank)
  // Compared with every lane it faced, so one matchup is held against the rest.
  const all = p.matchups.reduce((a, m) => ({ win: a.win + m.winRate * m.games, games: a.games + m.games }), { win: 0, games: 0 })
  const average = all.games ? all.win / all.games : 0
  const lanes = p.matchups.map(({ delta: _d, normal: _n, ...m }) => ({ ...m, versusAverage: m.winRate - average }))
  const enough = lanes.filter((m) => m.games >= 500)
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
  const wanted = against.map(plain)
  return {
    name: slug(p.champion.name.replace(/[^A-Za-z]/g, ''), p.role, ...(rank === 'emerald_plus' ? [] : [rank])),
    data: {
      ...p.champion, role: p.role, patch: p.build.patch, source: p.build.source, ...p.stats, ...(p.place && { tier: p.place.tier === 0 ? 'OP' : p.place.tier, place: p.place.rank, placesInRole: p.place.of }),
      hardest: [...enough].sort((a, b) => a.winRate - b.winRate).slice(0, LIST), easiest: [...enough].sort((a, b) => b.winRate - a.winRate).slice(0, LIST), common: lanes.slice(0, LIST),
      ...(wanted.length && { versus: lanes.filter((m) => wanted.includes(plain(m.name))) }),
      lengths: p.lengths.map((l) => ({ name: spell(l), winRate: l.winRate })),
      patches: p.trends.map((t) => ({ name: t.patch, winRate: t.win, pickRate: t.pick, banRate: t.ban })),
      ...(rank !== 'emerald_plus' && { note: 'Only the win, pick and ban rates and KDA are for this rank. Tier, matchups, lengths and patches are Emerald and above.' }),
    },
  }
}

export async function teammateFacts(cards: Cards, champion: string, role: Role, other: Role): Promise<Facts> {
  const list: (Icon & Rate)[] = await cards.teammates(champion, role, other)
  return { name: slug(champion.replace(/[^A-Za-z]/g, ''), role, 'with', other), data: { patch: (await cards.tierList(role, 1)).patch, source: 'OP.GG, ranked, Emerald and above', teammates: list.slice(0, 8) } }
}

export async function tierFacts(cards: Cards, role: Role): Promise<Facts> {
  const t = await cards.tierList(role, 15)
  return { name: slug(role, 'tiers'), data: { patch: t.patch, source: t.source, champions: t.rows.map(({ moved, tier, ...r }) => ({ ...r, tier: tier === 0 ? 'OP' : tier, placesGained: moved ?? 0 })) } }
}

const each = (g: GameRow) => {
  const minutes = Math.max(1, g.duration / 60)
  return {
    ...g.champion, date: new Date(g.playedAt).toISOString().slice(0, 10), result: g.result, kills: g.kills, deaths: g.deaths, assists: g.assists,
    kda: (g.kills + g.assists) / Math.max(1, g.deaths), csPerMinute: g.cs / minutes, goldPerMinute: g.gold / minutes, damagePerMinute: g.damage / minutes, killShare: g.killShare,
  }
}
/** Your own games only. Nobody else's name is in here, and neither is yours. */
export function playerFacts(p: Profile): Facts {
  const games = p.games.filter((g) => g.result !== 'remake').slice(0, 20).reverse()
  const mean = (f: (g: ReturnType<typeof each>) => number) => { const l = games.map(each).map(f); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0 }
  return {
    name: 'my_games',
    data: {
      source: 'Your saved games', games: games.length, winRate: mean((g) => (g.result === 'win' ? 1 : 0)), deathsPerGame: mean((g) => g.deaths), csPerMinute: mean((g) => g.csPerMinute), killShare: mean((g) => g.killShare),
      recent: games.map(each),
      champions: p.champions.slice(0, 8).map((c) => ({ name: c.name, icon: c.icon, games: c.games, wins: c.wins, winRate: c.games ? c.wins / c.games : 0, csPerMinute: c.csPerMinute })),
    },
  }
}
