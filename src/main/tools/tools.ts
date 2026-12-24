import { z } from 'zod'
import { describeData } from '../../shared/answer'
import { type Card, type Profile, RANKS, ROLES } from '../../shared/types'
import type { GameState } from '../../shared/types'
import type { DataDragon } from '../data/ddragon'
import { type Cards, describe } from './cards'
import { championFacts, type Facts, playerFacts, teammateFacts, tierFacts } from './facts'

export interface Tool { name: string; description: string; status: string; schema: z.ZodObject; run(args: unknown): Promise<string> }

const role = z.enum(ROLES)
const champion = z.string().min(1).max(40)
const short = z.string().min(1).max(240)

export function createTools(cards: Cards, dd: DataDragon, show: (card: Card) => void, live: () => { game: GameState | null; rulesPatch: string }, me: { text(): Promise<string>; current(): Promise<Profile | null> }, save: (facts: Facts) => void): Tool[] {
  const tool = <S extends z.ZodObject>(name: string, description: string, status: string, schema: S, run: (a: z.infer<S>) => Promise<string>): Tool =>
    ({ name, description, status, schema, run: async (raw) => run(schema.parse(raw)) })
  const draw = async (card: Card) => { show(card); return `Card shown. Data on it: ${describe(card)}` }
  const keep = (f: Facts) => { save(f); return describeData(f.name, f.data) }

  const game = () => { const g = live().game; if (!g) throw new Error('No game is running.'); return g }

  return [
    tool('show_worth', 'During a live game, draws how much gold the player is worth to the enemy right now, plus their item and unspent gold.', 'Working out your bounty',
      z.object({}), async () => {
        const g = game()
        if (!g.worth) throw new Error('Bounties are not calculated in this game mode.')
        return draw({ type: 'worth', time: g.time, champion: g.you.champion, worth: g.worth, itemGold: g.you.itemGold, unspent: g.unspent, rulesPatch: live().rulesPatch })
      }),
    tool('show_game', 'During a live game, draws both teams side by side: item gold, levels, kills, objectives and who is dead.', 'Comparing teams',
      z.object({}), async () => { const g = game(); return draw({ type: 'game', time: g.time, yours: g.yours, enemy: g.enemy }) }),
    tool('show_matchup', 'Draws a head-to-head lane matchup card: win rate with sample size, and builds that work in it. Also returns a rough lane tip that the player can\'t see.', 'Checking the matchup',
      z.object({ champion, opponent: champion, role }), async (a) => draw(await cards.matchup(a.champion, a.opponent, a.role))),
    tool('show_champions', 'Draws a comparison of 2 to 6 champions in one role: win, pick and ban rates.', 'Comparing champions',
      z.object({ champions: z.array(champion).min(2).max(6), role }), async (a) => draw(await cards.champions(a.champions, a.role))),
    tool('show_build', 'Draws a full build: runes, skill order, starting items, boots, core and later items. Pass opponent to tailor it to a lane matchup.', 'Looking up builds',
      z.object({ champion, role, opponent: champion.optional() }), async (a) => draw(await cards.build(a.champion, a.role, a.opponent))),
    tool('show_items', 'Draws 1 to 4 items side by side with current cost, stats and effects. Use for "which item" questions and to check any item fact.', 'Comparing items',
      z.object({ items: z.array(z.string().min(1).max(60)).min(1).max(4) }), async (a) => draw(await cards.items(a.items))),
    tool('show_tier_list', 'Draws the 12 best champions right now in a role.', 'Loading the tier list',
      z.object({ role }), async (a) => draw(await cards.tierList(a.role))),
    tool('show_options', 'Draws 2 or 3 choices with tradeoffs. Use for strategy and "what should I do" questions.', 'Weighing options',
      z.object({ title: short, options: z.array(z.object({ name: short, when: short, upside: short, downside: short })).min(2).max(3) }),
      async (a) => { show({ type: 'options', ...a }); return 'Card shown. Do not repeat its content in text.' }),
    tool('get_my_games', "Returns the player's own rank, most played champions and recent games with their stats. Use for any question about how they are doing or what they should improve.", 'Reading your games',
      z.object({}), async () => { const [said, p] = await Promise.all([me.text(), me.current()]); return p?.games.length ? `${said}\n\n${keep(playerFacts(p))}` : said }),
    tool('get_champion', "Looks up a champion's win, pick and ban rates, tier, hardest, easiest and most common lane matchups, win rate by game length, and the last 10 patches. Use for counters, matchup lists, scaling and trends. Pass against for named opponents, and rank for one rank's rates.", 'Looking up the champion',
      z.object({ champion, role: role.optional(), rank: z.enum(RANKS).optional(), against: z.array(champion).max(5).optional() }), async (a) => keep(await championFacts(cards, a.champion, a.role, a.rank, a.against))),
    tool('get_teammates', 'Looks up who a champion is played with in another role, with win rates together.', 'Looking up teammates',
      z.object({ champion, role, other: role }), async (a) => keep(await teammateFacts(cards, a.champion, a.role, a.other))),
    tool('get_tiers', "Looks up a role's 15 best champions as facts, to lay out yourself. To just show the list, use show_tier_list.", 'Loading the tier list',
      z.object({ role }), async (a) => keep(await tierFacts(cards, a.role))),
    tool('get_abilities', 'Returns a champion\'s current abilities and cooldowns. Use before stating any ability fact.', 'Reading abilities',
      z.object({ champion }), async (a) => JSON.stringify(await dd.abilities(await dd.champion(a.champion)))),
  ]
}
