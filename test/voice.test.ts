import { expect, test, vi } from 'vitest'
import { type Engine, type FromEngine, RATE, tidy, type ToEngine, Transcriber } from '../src/main/voice/transcriber'

/** Stands in for the model. It answers each sound with the text given. */
function fake(answer: (m: ToEngine) => FromEngine | null) {
  const made: { sent: ToEngine[]; ended: boolean; fail(e: Error): void }[] = []
  const spawn = (): Engine => {
    let hear: (m: FromEngine) => void = () => {}, broke: (e: Error) => void = () => {}
    const me = { sent: [] as ToEngine[], ended: false, fail: (e: Error) => broke(e) }
    made.push(me)
    return {
      postMessage: (m) => { me.sent.push(m); const a = answer(m); if (a) queueMicrotask(() => hear(a)) },
      on: (event: string, cb: any) => { if (event === 'message') hear = cb; else broke = cb },
      terminate: () => { me.ended = true },
    }
  }
  return { made, spawn }
}
const speech = (seconds = 1) => new Float32Array(seconds * RATE).fill(0.2)

test('sounds that Whisper writes down are not words', () => {
  expect(tidy(' [BLANK_AUDIO] ')).toBe('')
  expect(tidy(' Should I buy  boots? (keyboard clicking)')).toBe('Should I buy boots?')
})

test('speech comes back as text, and the model is only started once', async () => {
  const { made, spawn } = fake((m) => ({ id: m.id, text: ' Can we fight? ' }))
  const t = new Transcriber(spawn)
  t.warm()
  expect(await t.transcribe(speech())).toBe('Can we fight?')
  expect(await t.transcribe(speech())).toBe('Can we fight?')
  expect(made).toHaveLength(1)
  t.stop()
  expect(made[0]!.ended).toBe(true)
})

test('silence and a slip of the key never reach the model', async () => {
  const { made, spawn } = fake(() => null)
  const t = new Transcriber(spawn)
  expect(await t.transcribe(new Float32Array(RATE))).toBe('')
  expect(await t.transcribe(speech(0.1))).toBe('')
  expect(made).toHaveLength(0)
})

test('a recording that runs on is cut at a minute', async () => {
  const { made, spawn } = fake((m) => ({ id: m.id, text: 'ok' }))
  const t = new Transcriber(spawn)
  await t.transcribe(speech(70))
  expect(made[0]!.sent[0]!.pcm).toHaveLength(60 * RATE)
  t.stop()
})

test('a failed download says so and the next try starts over', async () => {
  let online = false
  const { made, spawn } = fake((m) => (online ? { id: m.id, text: 'hi' } : { id: m.id, error: 'fetch failed' }))
  const t = new Transcriber(spawn)
  await expect(t.transcribe(speech())).rejects.toThrow(/download the voice model/)
  online = true
  expect(await t.transcribe(speech())).toBe('hi')
  // A model that crashes is replaced.
  const waiting = t.transcribe(speech())
  made[0]!.fail(new Error('gone'))
  await expect(waiting).rejects.toThrow(/gone/)
  expect(await t.transcribe(speech())).toBe('hi')
  expect(made).toHaveLength(2)
  t.stop()
})

test('the model is let go after a while unused', async () => {
  vi.useFakeTimers()
  const { made, spawn } = fake((m) => ({ id: m.id, text: 'hi' }))
  const t = new Transcriber(spawn, () => {}, 1000)
  await t.transcribe(speech())
  vi.advanceTimersByTime(1001)
  expect(made[0]!.ended).toBe(true)
  vi.useRealTimers()
})

test('download progress is passed on', async () => {
  const shares: number[] = []
  const { spawn } = fake((m) => ({ id: m.id, text: 'hi' }))
  const t = new Transcriber(() => { const e = spawn(); const on = e.on.bind(e); e.on = ((event: string, cb: any) => { on(event as 'message', cb); if (event === 'message') cb({ loading: 0.5 }) }) as Engine['on']; return e }, (s) => shares.push(s))
  await t.transcribe(speech())
  expect(shares).toEqual([0.5])
  t.stop()
})
