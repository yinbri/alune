import { z } from 'zod'
import type { Arena } from '../../shared/types'
import { readClient } from './client'

const POLL = 60_000
const queue = z.object({
  gameMode: z.string().default(''), name: z.string().default(''), queueAvailability: z.string().default(''),
  isVisible: z.boolean().default(false), isCustom: z.boolean().default(false),
})

/**
 * Whether Arena can be queued, from the League client's list of queues. Null when the list says nothing.
 * Riot calls the mode CHERRY and gives each version its own queue, so the ID can't be relied on.
 */
export function readArena(raw: unknown): Arena | null {
  const list = z.array(queue).min(1).safeParse(raw).data
  if (!list) return null
  // Some queues are switched on but hidden, and can't be joined.
  const open = list.filter((q) => q.gameMode === 'CHERRY' && q.queueAvailability === 'Available' && q.isVisible && !q.isCustom)
  return { open: open.length > 0, names: [...new Set(open.map((q) => q.name || 'Arena'))] }
}

/** Arena comes and goes, so this keeps checking whether it's on. Null while the League client is closed. */
export class ArenaWatch {
  current: Arena | null = null
  private timer?: NodeJS.Timeout
  private stopped = false

  constructor(private onChange: (a: Arena | null) => void, private read: (url: string) => Promise<unknown> = readClient) {}
  start(): void { void this.poll() }
  stop(): void { this.stopped = true; clearTimeout(this.timer) }

  async check(): Promise<void> {
    const now = readArena(await this.read('/lol-game-queues/v1/queues').catch(() => null))
    if (this.stopped || JSON.stringify(now) === JSON.stringify(this.current)) return
    this.current = now
    this.onChange(now)
  }
  private async poll() {
    await this.check()
    if (!this.stopped) this.timer = setTimeout(() => void this.poll(), POLL)
  }
}
