import fs from 'node:fs'
import { describe as tell, merge } from '../src/main/tools/cards'
import { describe as group, expect, test } from 'vitest'
import { splitItem } from '../src/main/data/ddragon'
import { parseOpgg } from '../src/main/data/opgg-format'
import { Store } from '../src/main/store'
import { startToolServer } from '../src/main/tools/server'
import { createTools } from '../src/main/tools/tools'

const fixture = (n: string) => fs.readFileSync(`test/fixtures/opgg-${n}.txt`, 'utf8')

group('OP.GG format', () => {
  test('adds the same table up across matchups', () => {
    const a = [{ id: 1, play: 60, win: 30, pick_rate: 0.6 }, { id: 2, play: 40, win: 10, pick_rate: 0.4 }]
    const b = [{ id: 2, play: 150, win: 90, pick_rate: 0.5 }, { id: 3, play: 30, win: 15, pick_rate: 0.1 }]
    const { rows, games } = merge([a, null, b, []], (r) => String(r.id))
    expect(games).toBe(400)
    expect(rows).toEqual([{ id: 2, play: 190, win: 100, pick_rate: 0.475 }, { id: 1, play: 60, win: 30, pick_rate: 0.15 }, { id: 3, play: 30, win: 15, pick_rate: 0.075 }])
  })
  test('reads a real champion analysis', () => {
    const { data } = parseOpgg(fixture('analysis')) as any
    expect(data.damage_type).toBe('AP')
    expect(data.core_items).toEqual({ ids: [3118, 4645, 3157], ids_names: ['Malignance', 'Shadowflame', "Zhonya's Hourglass"], play: 7378, win: 3851, pick_rate: 0.12 })
    expect(data.skill_masteries.ids).toEqual(['Q', 'W', 'E'])
  })
  test('reads a real tier list and a JSON guide', () => {
    expect((parseOpgg(fixture('meta')) as any).data.positions.mid[0]).toMatchObject({ champion: 'Ahri', play: 232093, tier: 0 })
    expect((parseOpgg(fixture('guide')) as any).data.counters.find((c: any) => c.champion_name === 'Zed')).toMatchObject({ play: 4119, win: 2104 })
  })
  test('handles escapes, empty values and nesting', () => {
    expect(parseOpgg('class A: x,y,z\nclass B: q\n\nA("say \\"hi\\", (ok)",[],[B(-1.5),B(null),B(True)])')).toEqual({ x: 'say "hi", (ok)', y: [], z: [{ q: -1.5 }, { q: null }, { q: true }] })
  })
  test('rejects broken text instead of guessing', () => {
    for (const bad of ['class A: x\n\nA(1,2)', 'class A: x\n\nA([1,2', 'Nope(1)', 'class A: x\n\nA(1) extra']) expect(() => parseOpgg(bad)).toThrow(/OP.GG format/)
  })
})

test('splits item stats from effects', () => {
  expect(splitItem('<mainText><stats><attention>90</attention> Ability Power<br><attention>15</attention> Ability Haste</stats><br><br><passive>Scorn</passive><br>Gain 20 Haste.</mainText>'))
    .toEqual({ stats: ['90 Ability Power', '15 Ability Haste'], effects: 'Scorn Gain 20 Haste.' })
})

test('cache serves stale data when a refresh fails', async () => {
  const s = new Store(':memory:')
  let n = 0
  expect(await s.cached('k', 1000, async () => ++n)).toBe(1)
  expect(await s.cached('k', 1000, async () => ++n)).toBe(1)
  expect(await s.cached('k', -1, async () => ++n)).toBe(2)
  expect(await s.cached('k', -1, async () => { throw new Error('offline') })).toBe(2)
  await expect(s.cached('new', 1000, async () => { throw new Error('offline') })).rejects.toThrow('offline')
})

test('tool server needs the token and reports bad input', async () => {
  const shown: unknown[] = []
  const server = await startToolServer(createTools({} as any, {} as any, {} as any, (c) => shown.push(c), () => ({ game: null, rulesPatch: '16.24' }), { text: async () => '{}', current: async () => null }, () => {}))
  const post = (method: string, params: object, token = server.token) =>
    fetch(server.url, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
  expect((await post('tools/list', {}, 'wrong')).status).toBe(401)
  expect(((await (await post('tools/list', {})).json()) as any).result.tools).toHaveLength(15)
  const bad = (await (await post('tools/call', { name: 'show_matchup', arguments: { champion: 'Ahri', opponent: 'Zed', role: 'river' } })).json()) as any
  expect(bad.result.isError).toBe(true)
  const option = { name: 'a', when: 'b', upside: 'c', downside: 'd' }
  await post('tools/call', { name: 'show_options', arguments: { title: 't', options: [option, option] } })
  expect(shown).toEqual([{ type: 'options', title: 't', options: [option, option] }])
  server.close()
})

test('the AI gets the chosen runes, not the pictures of every rune', () => {
  const page = { trees: [{ name: 'Domination', icon: 'x', rows: [[{ name: 'Dark Harvest', icon: 'x', on: false }]] }], shards: [] }
  const said = tell({ type: 'build', role: 'mid', patch: '26.24', source: 'OP.GG', champion: { name: 'Ahri', icon: 'x' }, against: null, skillOrder: [], starter: null, boots: null, core: [], later: [], runes: { primary: 'Domination', secondary: 'Sorcery', names: ['Electrocute'], winRate: 0.5, games: 9, page, ids: { primary: 8100, secondary: 8200, runes: [8112], shards: [5008] } } })
  expect(said).toContain('Electrocute')
  expect(said).not.toMatch(/Dark Harvest|icon|8112/)
})
