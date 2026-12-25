import fs from 'node:fs'
import { expect, test } from 'vitest'
import { type RawAugment, ArenaData, augmentText, findAugment } from '../src/main/data/arena'
import { ArenaWatch, readArena } from '../src/main/league/arena'
import { digest, gameText } from '../src/main/league/digest'
import { rulesSchema } from '../src/main/league/rules'
import { snapshotSchema } from '../src/main/league/snapshot'
import { Store } from '../src/main/store'
import { createTools } from '../src/main/tools/tools'
import { arenaGame } from './mock-game'

const queue = (id: number, name: string, on: boolean, more = {}) => ({ id, name, gameMode: 'CHERRY', queueAvailability: on ? 'Available' : 'PlatformDisabled', isVisible: on, isEnabled: on, isCustom: false, ...more })
const ranked = queue(420, 'Ranked Solo/Duo', true, { gameMode: 'CLASSIC' })
/** Arena's queues as the League client really lists them, old versions included. */
const arena = (on: boolean) => [ranked, queue(1700, 'Arena', false), queue(1704, 'Arena (PBE 2v2)', false), queue(1710, 'Arena', false), queue(1740, 'Bravery Arena', false), queue(1750, 'Arena 3x6', on)]

test('tells whether Arena can be queued', () => {
  expect(readArena(arena(true))).toEqual({ open: true, names: ['Arena 3x6'] })
  expect(readArena(arena(false))).toEqual({ open: false, names: [] })
  expect(readArena([ranked])).toEqual({ open: false, names: [] })
})

test('hidden and custom Arena queues do not count', () => {
  expect(readArena([queue(1, 'Arena', true, { isVisible: false }), queue(2, 'Arena', true, { isCustom: true })])).toEqual({ open: false, names: [] })
})

test('does not call Arena closed when the client gives no answer', () => {
  for (const raw of [null, [], {}, 'x']) expect(readArena(raw)).toBeNull()
})

test('reports changes once and forgets them when the client closes', async () => {
  const seen: unknown[] = []
  let answer: () => unknown = () => arena(false)
  const w = new ArenaWatch((a) => seen.push(a), async () => answer())
  await w.check()
  await w.check()
  answer = () => arena(true)
  await w.check()
  answer = () => { throw new Error('closed') }
  await w.check()
  expect(seen).toEqual([{ open: false, names: [] }, { open: true, names: ['Arena 3x6'] }, null])
  expect(w.current).toBeNull()
})

const rules = rulesSchema.parse(JSON.parse(fs.readFileSync('knowledge/rules.json', 'utf8')))
const live = (raw: object = arenaGame()) => digest(snapshotSchema.parse(raw), new Map(), rules)!
const names = (l: { champion: string }[]) => l.map((p) => p.champion)

test('works out Arena teams from shared kills', () => {
  const g = live()
  expect(names(g.yours.players)).toEqual(['Katarina', 'Jhin', 'Mordekaiser'])
  expect(g.arena!.teams.map(names)).toEqual([['Talon', 'Akali', 'Caitlyn'], ['Illaoi', 'Blitzcrank', 'Singed'], ['Draven', 'Aatrox', 'Rell'], ['Illaoi', 'Master Yi'], ['Braum', 'Ezreal', 'Swain']])
  expect(names(g.arena!.unplaced)).toEqual(['Lulu'])
  expect(g).toMatchObject({ standard: false, worth: null, objectives: [] })
})

test('says teammates are unknown before anyone shares a kill', () => {
  const g = live({ ...arenaGame(), events: { Events: [] } })
  expect(names(g.yours.players)).toEqual(['Katarina'])
  expect(g.arena!.unplaced).toHaveLength(17)
  expect(gameText(g)).toMatch(/YOUR TEAMMATES: none known yet \(2 not known yet/)
})

test('tells the AI about the Arena game without names or cooldowns', () => {
  const said = gameText(live(), ['Vanish'])
  expect(said).toContain('YOUR AUGMENTS: Vanish')
  expect(said).toContain("[Sorcerer's Shoes, Galeforce], Flee/Flash")
  expect(said).toMatch(/OTHER TEAM 4 \(someone missing\):\n- Illaoi/)
  expect(said).not.toMatch(/cooldown|<i>|Player\d|Sweeper|dragons|cs /)
  expect(gameText(live())).toContain('The player has not entered any')
})

const raw = (name: string, tooltip: string, dataValues: Record<string, number[]> = {}, more: Partial<RawAugment> = {}): RawAugment => ({ id: 1, name, desc: 'Short version.', tooltip, rarity: 1, iconSmall: 'a.png', dataValues, ...more })
const levels = [2, 2, 2]
test('fills in augment numbers by level and leaves out unknown ones', () => {
  expect(augmentText(raw('a', 'Gain <crit>%i:scaleCrit% @CritChance*100@% Crit</crit>.', { CritChance: [0.5, 0.5, 0.75, 1], MaxLevel: levels }))).toBe('Gain 50/75% Crit.')
  expect(augmentText(raw('a', 'Deal @Total@ (@f1@ + @f2@) magic damage {{ Item_Keyword_OnHit }}.<br><br>Damage dealt: @f3@'))).toBe('Deal some magic damage on-hit.')
  // Riot's long text for Warmup Routine says 2000%. The short one has it right.
  expect(augmentText(raw('a', 'Up to @MaxStacks*100@%.', { MaxStacks: [20, 20] }, { desc: 'Up to @MaxStacks@%.' }))).toBe('Up to 20%.')
  expect(augmentText(raw('a', 'Gain @Regen*100@% Health Regen.', { Regen: [6, 6, 12], MaxLevel: levels }))).toBe('Gain 600/1200% Health Regen.')
  expect(augmentText(raw('a', 'Uses: @f1@'))).toBe('Short version.')
})

test('finds augments from rough spelling', () => {
  const all = ['Typhoon', "Can't Touch This", 'Bread And Butter', 'Bread And Jam', 'Quest: Mad Hatter'].map((name) => ({ name, icon: '', rarity: 'Gold' as const, text: '' }))
  const found = (q: string) => findAugment(all, q)?.name
  expect(['typhon', 'cant touch', 'mad hatter', 'Bread and jam'].map(found)).toEqual(['Typhoon', "Can't Touch This", 'Quest: Mad Hatter', 'Bread And Jam'])
  // Two fit, so it doesn't guess.
  expect(found('bread and')).toBeUndefined()
  expect(found('')).toBeUndefined()
})

test('the AI can read augments and Arena items, and never sees win rates', async () => {
  const dd = { patch: async () => '16.24', arenaItems: async () => [{ id: 446671, name: 'Galeforce', gold: 2750, stats: ['60 Attack Damage'], effects: '' }, { id: 223089, name: "Rabadon's Deathcap", gold: 2500, stats: ['130 Ability Power'], effects: '' }] } as any
  const data = new ArenaData(new Store(':memory:'), dd, async () => ({ augments: [raw('Typhoon', 'Fires a bolt.', {}, { rarity: 0 }), raw('Vanish', 'Hide.'), raw('Level Augments', 'x', {}, { rarity: 4 })] }))
  const asked: unknown[] = []
  const cards = { items: async (n: string[], arena: boolean) => { asked.push([n, arena]); return { type: 'items', patch: '', source: '', items: [] } } } as any
  const tools = createTools(cards, dd, data, () => {}, () => ({ game: live(), rulesPatch: '' }), { text: async () => '', current: async () => null }, () => {})
  const run = (name: string, args: object = {}) => tools.find((t) => t.name === name)!.run(args)
  expect(await run('get_augments', { names: ['typhon', 'Nope'] })).toBe('Typhoon (Silver): Fires a bolt.\nNo augment called "Nope". Ask the player to check the name.')
  expect(await run('get_augments')).not.toContain('Level Augments')
  expect(await run('get_arena_items', { stat: 'ability power' })).toBe("Rabadon's Deathcap, 2500 gold: 130 Ability Power")
  await run('show_items', { items: ['Galeforce'] })
  expect(asked).toEqual([[['Galeforce'], true]])
  await expect(run('show_game')).rejects.toThrow(/Arena/)
  await expect(run('show_worth')).rejects.toThrow(/not calculated/)
})
