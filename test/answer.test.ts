import { expect, test } from 'vitest'
import { type Data, describeData, evaluate, fill, format, parseAnswer, type Tag, trimUnfinished } from '../src/shared/answer'
import { ChatCheck } from '../src/main/league/chat-check'

const data: Data = { ahri_mid: { winRate: 0.5, games: 1200, hardest: [{ name: 'Aurora', winRate: 0.476, versusAverage: -0.024 }], constructorish: 1 }, cs: 6 }
const show = (f: string) => format(evaluate(f, data))

test('formulas read looked-up facts and do sums', () => {
  expect(show('ahri_mid.winRate')).toBe('50.00%')
  expect(show('ahri_mid.hardest[0].versusAverage')).toBe('−2.40')
  expect(show('points(ahri_mid.hardest[0].winRate - ahri_mid.winRate)')).toBe('−2.40')
  expect(show('round((cs + 2) * 20 / 3)')).toBe('53')
  expect(evaluate('0.99', data).known).toBe(false)
  expect(evaluate('ahri_mid.winRate * 100', data).known).toBe(true)
  expect(fill('She wins {ahri_mid.winRate} of games', data)).toBe('She wins 50.00% of games')
})

test('formulas can never reach code', () => {
  for (const f of ['constructor', 'ahri_mid.constructor', 'ahri_mid.__proto__', 'toString(1)', 'constructor(1)', 'ahri_mid.hardest.map', 'alert(1)', 'window.companion', '1/0', '1 +', '((1)', 'a => 1', 'cs; 2', '', '('.repeat(150)]) expect(show(f), f).toBe('–')
})

test('reads nested tags, and leaves out everything it does not know', () => {
  const [intro, card] = parseAnswer('Hi **you**.\n<card title="A > B"><row><stat label="x" value={ahri_mid.winRate} /></row></card><script>alert(1)</script><img src=x onerror="a()">') as [string, Tag]
  expect(intro).toContain('Hi')
  expect(card.attrs.title).toEqual({ text: 'A > B' })
  expect((card.children[0] as Tag).children[0]).toMatchObject({ tag: 'stat', attrs: { value: { formula: 'ahri_mid.winRate' } } })
  expect(parseAnswer('</card>text<stat label="a" value="b">after')).toMatchObject(['text', { tag: 'stat' }, 'after'])
  expect(parseAnswer('```jsx\n<note>hi</note>\n```')).toMatchObject([{ tag: 'note', children: ['hi'] }])
  expect(parseAnswer('Cost < 300 and 5 > 3')).toEqual(['Cost < 300 and 5 > 3'])
})

test('never shows half a tag while an answer streams in', () => {
  const full = 'Ahri <champ name="Ahri" /> wins {ahri_mid.winRate}.\n<card title="Hard > easy"><pick of={ahri_mid.hardest} as="foe"><stat label="Wins" value={foe.winRate} /></pick></card>\nDone.'
  const words = (ns: ReturnType<typeof parseAnswer>): string => ns.map((n) => (typeof n === 'string' ? n.replace(/<champ [^>]*>/g, '') : words(n.children))).join('')
  for (let i = 1; i <= full.length; i++) expect(fill(words(parseAnswer(trimUnfinished(full.slice(0, i)))), data), String(i)).not.toMatch(/[<>{]|title|value=/)
})

test('the AI sees facts formatted, without picture links', () => {
  expect(describeData('x', { icon: 'https://a', winRate: 0.4761, games: 12, kda: 2.34567 })).toBe('Saved as x. {"winRate":"47.61%","games":12,"kda":2.35}')
})

test('the chat check keeps counts and nothing anyone said', async () => {
  let sent = 2
  const kept: unknown[] = []
  const check = new ChatCheck((r) => kept.push(r), async (url) => (url.endsWith('conversations') ? [{ id: 'secret-room', type: 'game', name: 'Somebody' }] : Array.from({ length: sent++ }, () => ({ body: 'Udyr used flash', fromId: 'Somebody' }))), 5)
  check.playing(true)
  await new Promise((r) => setTimeout(r, 80))
  check.playing(false)
  const last = kept.at(-1) as { counts: { game: { first: number; now: number } } }
  expect(last.counts.game.first).toBe(2)
  expect(last.counts.game.now).toBeGreaterThan(2)
  expect(JSON.stringify(kept)).not.toMatch(/Somebody|flash|secret/i)
  const n = kept.length
  await new Promise((r) => setTimeout(r, 30))
  expect(kept.length).toBeLessThanOrEqual(n + 1)
})
