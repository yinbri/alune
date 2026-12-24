import { expect, test } from 'vitest'
import { CodexProvider } from '../src/main/ai/codex'
import type { AiStatus, Choice } from '../src/shared/types'

const listed = (id: string, efforts: string[], more = {}) => ({ id, displayName: id.replace('gpt', 'GPT').replace(/-([a-z])/, (_, c: string) => `-${c.toUpperCase()}`), hidden: false, isDefault: false, supportedReasoningEfforts: efforts.map((reasoningEffort) => ({ reasoningEffort })), serviceTiers: [{ id: 'priority' }], ...more })
const all = ['low', 'medium', 'high', 'persistent']
const codex = [listed('gpt-6.3-astra', all, { isDefault: true }), listed('gpt-6.2-sol', all), listed('gpt-6-sol', all), listed('gpt-6-luna', ['low', 'medium'], { serviceTiers: [] }), listed('gpt-7-secret', all, { hidden: true })]

async function provider(models: unknown[], saved: Choice | null = null) {
  let status: AiStatus = { state: 'starting' }
  const sent: Record<string, unknown>[] = []
  const ai = new CodexProvider({ workspace: '', tools: { url: '', token: '' } as never, toolStatus: () => undefined, instructions: () => '', onStatus: (s) => { status = s }, choice: { load: () => saved, save: (c) => { saved = c } } }) as any
  ai.call = async (method: string, params: Record<string, unknown>) => {
    if (method === 'account/read') return { account: {} }
    if (method === 'model/list') return { data: models }
    if (method === 'thread/start') return { thread: { id: 't' } }
    sent.push(params); setTimeout(() => ai.turn?.finish(), 0)
    return {}
  }
  await ai.refreshAccount()
  return { ai, picker: () => status.picker!, ask: async () => { await ai.send({ threadId: null, history: '', text: 'q' }, () => {}, () => {}); return sent.at(-1)! } }
}

test('answers with the newest Sol on medium until something else is picked', async () => {
  const { ai, picker, ask } = await provider(codex)
  expect(picker().choice).toEqual({ model: 'gpt-6.2-sol', effort: 'medium', fast: false })
  expect(picker().models.map((m) => m.name)).toEqual(['GPT-6.3 Astra', 'GPT-6.2 Sol', 'GPT-6 Sol', 'GPT-6 Luna'])
  expect(picker().models[0]!.efforts).toEqual(['low', 'medium', 'high'])
  expect(await ask()).toMatchObject({ model: 'gpt-6.2-sol', effort: 'medium', serviceTier: null })
  ai.choose({ model: 'gpt-6.3-astra', effort: 'high', fast: true })
  expect(await ask()).toMatchObject({ model: 'gpt-6.3-astra', effort: 'high', serviceTier: 'priority' })
  ai.choose({ model: 'gpt-6-luna', effort: 'high', fast: true })
  expect(picker().choice).toEqual({ model: 'gpt-6-luna', effort: 'medium', fast: false })
  ai.choose(null)
  expect(picker().choice).toEqual(picker().standard)
})

test('falls back when a picked model is gone, or there is no Sol', async () => {
  expect((await provider(codex, { model: 'gpt-4-old', effort: 'low', fast: true })).picker().choice.model).toBe('gpt-6.2-sol')
  expect((await provider([codex[3], codex[0]])).picker().choice.model).toBe('gpt-6.3-astra')
})
