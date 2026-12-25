/** Whisper wants 16,000 samples a second, one channel. */
export const RATE = 16_000
/** Longer than any question. Recording stops by itself here. */
export const LONGEST = 60
const SHORTEST = 0.3
/** Below this the microphone heard nothing, and Whisper would make words up. */
const QUIET = 0.01
const IDLE = 10 * 60_000

export type ToEngine = { id: number; pcm?: Float32Array }
export type FromEngine = { id: number; text?: string; error?: string } | { loading: number }
export interface Engine { postMessage(m: ToEngine): void; on(event: 'message', cb: (m: FromEngine) => void): void; on(event: 'error', cb: (e: Error) => void): void; terminate(): unknown }

/** Whisper writes sounds as [BLANK_AUDIO] or (wind blowing). Those aren't words. */
export const tidy = (text: string) => text.replace(/\[[^\]]*\]|\([^)]*\)|[♪*]/g, ' ').replace(/\s+/g, ' ').trim()

const loud = (pcm: Float32Array) => { let top = 0; for (const x of pcm) { const a = Math.abs(x); if (a > top) top = a }; return top }

/**
 * Turns speech into text on this PC. Nothing you say is sent anywhere as sound.
 * The model runs on its own thread, so the app stays quick, and is let go after a while unused.
 */
export class Transcriber {
  private engine?: Engine
  private nextId = 0
  private waiting = new Map<number, { resolve(text: string): void; reject(e: Error): void }>()
  private timer?: NodeJS.Timeout

  constructor(private spawn: () => Engine, private onLoading: (share: number) => void = () => {}, private idle = IDLE) {}

  private run(pcm?: Float32Array): Promise<string> {
    if (!this.engine) {
      const engine = this.engine = this.spawn()
      const fail = (e: Error) => {
        if (this.engine !== engine) return
        this.engine = undefined
        for (const w of this.waiting.values()) w.reject(e)
        this.waiting.clear()
      }
      engine.on('message', (m) => {
        if ('loading' in m) return this.onLoading(m.loading)
        const w = this.waiting.get(m.id)
        this.waiting.delete(m.id)
        if (m.error !== undefined) w?.reject(new Error(m.error)); else w?.resolve(m.text ?? '')
      })
      engine.on('error', fail)
    }
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.stop(), this.idle)
    const id = ++this.nextId
    return new Promise((resolve, reject) => { this.waiting.set(id, { resolve, reject }); this.engine!.postMessage({ id, ...(pcm && { pcm }) }) })
  }

  /** Loads the model while you're still talking. */
  warm(): void { void this.run().catch(() => {}) }

  /** Empty when nothing was said. */
  async transcribe(pcm: Float32Array): Promise<string> {
    if (pcm.length < SHORTEST * RATE || loud(pcm) < QUIET) return ''
    try { return tidy(await this.run(pcm.subarray(0, LONGEST * RATE))) } catch (e) {
      throw new Error(/fetch|network|ENOTFOUND|ECONN|timed? ?out/i.test((e as Error).message) ? "Couldn't download the voice model. Check your connection and try again." : `Couldn't turn that into text. ${(e as Error).message}`)
    }
  }

  stop(): void {
    clearTimeout(this.timer)
    const engine = this.engine
    this.engine = undefined
    for (const w of this.waiting.values()) w.reject(new Error('Voice input was stopped.'))
    this.waiting.clear()
    void engine?.terminate()
  }
}
