import fs from 'node:fs'
import vm from 'node:vm'
import { expect, test } from 'vitest'
import { format } from '../src/shared/answer'
import { compile, type Piece } from '../src/shared/jsx'

const data = { ahri_mid: { winRate: 0.51, hardest: [{ name: 'Aurora', winRate: 0.476, games: 1873 }, { name: 'Vex', winRate: 0.483, games: 9000 }] } }
/** The real runtime, in a bare context instead of the sandbox's worker. */
function start() {
  let said = ''
  const self: Record<string, any> = { postMessage: (t: string) => { said = t } }
  vm.runInNewContext(fs.readFileSync('src/renderer/src/jsx/runtime.js', 'utf8'), { self })
  return (m: { data?: unknown; pieces?: Piece[]; call?: string; args?: unknown[] }) => { self.onmessage({ data: m }); return JSON.parse(said) }
}
const run = (text: string) => start()({ data, pieces: compile(text)!.pieces })
const find = (tree: any[], t: string): any[] => tree.flatMap((n) => (typeof n === 'string' || !n.t ? [] : [...(n.t === t ? [n] : []), ...find(n.c, t)]))

const FULL = `Pick **Vex** or Aurora.
<script>
const [foe, setFoe] = useState(ahri_mid.hardest[0])
const less = (a, b) => a < b // a comment with <Card> and "quotes
const label = \`\${foe.name}'s lane\`
</script>
<Card title={label}>
  <ChampionPicker of={ahri_mid.hardest} value={foe} onChange={setFoe} />
  <Row>{ahri_mid.hardest.filter((h) => less(h.winRate, 0.6)).map((h) => <Stat key={h.name} label={\`Into \${h.name}\`} value={h.winRate} note={h.games > 5000 ? 'a lot' : "it's few"} />)}</Row>
  {foe.name === 'Vex' && <Note>She can't dash away.</Note>}
</Card>
Ahri wins {foe.winRate} there, and 3 < 4.`

test('leaves answers without components to the older format', () => {
  expect(compile('Just **text** with 3 < 4')).toBeNull()
  expect(compile('<card title="x"><stat label="a" value={ahri_mid.winRate} /></card>')).toBeNull()
})

test('runs a whole answer, and clicks change it', () => {
  const send = start()
  const program = compile(FULL)!
  expect(program.lead).toBe('Pick **Vex** or Aurora.\n')
  const first = send({ data, pieces: program.pieces })
  expect(first.errors).toEqual([])
  expect(find(first.tree, 'Stat').map((s) => [s.p.label, s.p.value, s.p.value$key, s.p.note])).toEqual([['Into Aurora', 0.476, 'winRate', "it's few"], ['Into Vex', 0.483, 'winRate', 'a lot']])
  expect(find(first.tree, 'Card')[0].p.title).toBe("Aurora's lane")
  expect(find(first.tree, 'Note')).toHaveLength(0)
  expect(first.tree).toContainEqual({ n: 0.476, key: 'winRate' })
  const next = send({ call: find(first.tree, 'ChampionPicker')[0].p.onChange.$fn, args: [data.ahri_mid.hardest[1]] })
  expect(find(next.tree, 'Card')[0].p.title).toBe("Vex's lane")
  expect(find(next.tree, 'Note')[0].c).toEqual(["She can't dash away."])
})

test('every half-written step draws without errors or stray symbols, and keeps what was picked', () => {
  const send = start()
  let picked = false
  for (let i = 1; i <= FULL.length; i++) {
    const program = compile(FULL.slice(0, i), i < FULL.length)
    if (!program) continue
    const { tree, errors } = send({ data, pieces: program.pieces })
    expect(errors, FULL.slice(0, i)).toEqual([])
    const words = (ns: any[]): string => ns.map((n) => (typeof n === 'string' ? n : n.t ? words(n.c) : '')).join('')
    expect(words(tree).replace('3 < 4', '').replace(/3 <?\s*$/, ''), FULL.slice(0, i)).not.toMatch(/[<>{}]/)
    const picker = find(tree, 'ChampionPicker')[0]
    if (picker && !picked) { picked = true; send({ call: picker.p.onChange.$fn, args: [data.ahri_mid.hardest[1]] }) }
    if (picked && picker && find(tree, 'Stat').length) expect(find(tree, 'Card')[0].p.title).toBe("Vex's lane")
  }
  expect(picked).toBe(true)
})

test('one broken piece never takes down the rest', () => {
  const { tree, errors } = run('<Note>one</Note>\n<Stat label="x" value={nothing.here} />\n<Stat label="y" value={1 +* 2} />\n<Note>two</Note>\n<Foo><Note>three</Note></Foo>')
  expect(find(tree, 'Note').map((n) => n.c[0])).toEqual(['one', 'two', 'three'])
  expect(errors).toHaveLength(2)
  const clash = run('<script>const a = 1</script><Note>{a}</Note><script>const a = 2</script><Note>late</Note>')
  expect(find(clash.tree, 'Note')[0].c).toEqual([{ n: 1 }])
  expect(run('<script>const a = missing.x</script><Note>late</Note>').errors[0]).toContain('missing')
})

test('closes what was left open, and ignores what was never opened', () => {
  expect(find(run('<Card title="a"><Row><Note>x</Card>after').tree, 'Card')[0].c[0].t).toBe('Row')
  expect(run('</Card><Note>x</Note></Row>').errors).toEqual([])
  expect(find(run('<Card><Stat label="a" value="55%"><Note>x</Note></Card>').tree, 'Stat')[0].p.value$typed).toBe(true)
})

test('rates look right from either side, and gaps are in points', () => {
  const shown = (v: string) => { const p = find(run(`<Stat label="a" value={${v}} />`).tree, 'Stat')[0].p; return format({ value: p.value, key: p.value$key, known: true }) }
  expect(shown('ahri_mid.hardest[0].winRate')).toBe('47.60%')
  expect(shown('1 - ahri_mid.hardest[0].winRate')).toBe('52.40%')
  expect(shown('(1 - ahri_mid.hardest[0].winRate)')).toBe('52.40%')
  expect(shown('ahri_mid.hardest[0].winRate - ahri_mid.winRate')).toBe('−3.40')
  expect(shown('ahri_mid.hardest[1].games - ahri_mid.hardest[0].games')).toBe('7,127')
})

test('own components keep their own state', () => {
  const send = start()
  const text = '<script>function Counter({ name }) { const [n, setN] = useState(0); return <Button onClick={() => setN(n + 1)}>{name} {n}</Button> }</script><Counter name="a" /><Counter name="b" />'
  const first = send({ data, pieces: compile(text)!.pieces })
  const next = send({ call: find(first.tree, 'Button')[1].p.onClick.$fn, args: [] })
  expect(find(next.tree, 'Button').map((b) => b.c.at(-1).n)).toEqual([0, 1])
})

test('gives up on layouts that never settle or never end', () => {
  expect(run('<script>const [n, setN] = useState(0); setN(n + 1)</script><Note>{n}</Note>').tree).toHaveLength(1)
  expect(run('<Row>{Array.from({ length: 1e4 }, (_, i) => <Note>{i}</Note>)}</Row><Note>ok</Note>')).toMatchObject({ tree: [{ t: 'Note' }], errors: ['The layout was too big.'] })
})

test('a map keeps its pins, routes and areas, even when a slash is forgotten', () => {
  const { tree } = run('<MiniMap area="top"><Pin of="Vi" at="your red buff"><Path via="Vi > top lane" /><Zone at="baron" tone="danger" /></MiniMap>\nAfter.')
  const [map] = find(tree, 'MiniMap')
  expect(map.c.map((n: any) => n.t)).toEqual(['Pin', 'Path', 'Zone'])
  expect(map.p.area).toBe('top')
})

test('layout blocks: a forgotten slash on a divider keeps the rows after it, and rows nest in columns', () => {
  const { tree, errors } = run('<Card><Col><Row justify="between"><Text>a</Text><Text weight="medium">b</Text></Row><Divider><Row><Caption>c</Caption></Row></Col></Card>after')
  expect(errors).toEqual([])
  const col = find(tree, 'Col')[0]
  expect(col.c.map((c: { t: string }) => c.t)).toEqual(['Row', 'Divider', 'Row'])
  expect(find(tree, 'Divider')[0].c).toEqual([])
  expect(find(tree, 'Grid')).toEqual([])
  expect(find(run('<Grid columns={9}><Title size="xl">x</Title></Grid>').tree, 'Grid')[0].p.columns).toBe(9) // The app clamps it to 4 when drawing.
})

test('visual blocks: charts and checklists hold nothing, and a tile keeps what is inside it', () => {
  const { tree, errors } = run('<Row><Tile of="Ahri"><Columns of={ahri_mid.hardest}><Badge tone="good">Easy</Badge></Tile></Row><Checklist items={["a", "b"]}><Callout tone="danger" title="t">x</Callout>')
  expect(errors).toEqual([])
  expect(find(tree, 'Tile')[0].c.map((c: { t: string }) => c.t)).toEqual(['Columns', 'Badge'])
  expect(find(tree, 'Checklist')[0].p.items).toEqual(['a', 'b'])
  expect(find(tree, 'Callout')[0].p.tone).toBe('danger')
})

test('game pictures: abilities, runes and spells hold nothing and can sit in a sentence', () => {
  const { tree, errors } = run('<Card>Open with <Ability of="Ahri" slot="E">, then <Rune name="Electrocute"> and <Spell name="Flash">.<Kit of="Ahri"><Splash of="Ahri"></Card>')
  expect(errors).toEqual([])
  const inside = find(tree, 'Card')[0].c.filter((c: unknown) => typeof c !== 'string').map((c: { t: string }) => c.t)
  expect(inside).toEqual(['Ability', 'Rune', 'Spell', 'Kit', 'Splash'])
  expect(find(tree, 'Ability')[0].p).toMatchObject({ of: 'Ahri', slot: 'E' })
})
