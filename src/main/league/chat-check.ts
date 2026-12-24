import { z } from 'zod'
import { readClient } from './client'

const EVERY = 15_000
const chats = z.array(z.object({ id: z.string(), type: z.string() }))

/** How many messages each kind of chat had when first seen in the game, and how many it has now. */
export type ChatCounts = Record<string, { first: number; now: number }>

/**
 * Finds out whether the League client can see in-game chat, which would let the app react to it.
 * It only counts messages. What they say and who wrote them is never kept.
 */
export class ChatCheck {
  private timer?: NodeJS.Timeout
  private on = false
  private seen = new Map<string, { type: string; first: number; now: number }>()

  constructor(private keep: (r: { at: number; checks: number; counts: ChatCounts }) => void, private read: (url: string) => Promise<unknown> = readClient, private every = EVERY) {}

  playing(on: boolean): void {
    if (on === this.on) return
    this.on = on
    clearTimeout(this.timer)
    if (on) { this.seen.clear(); void this.look(1) }
  }

  private async look(checks: number) {
    try {
      for (const c of chats.parse(await this.read('/lol-chat/v1/conversations'))) {
        const list = await this.read(`/lol-chat/v1/conversations/${encodeURIComponent(c.id)}/messages`)
        const now = Array.isArray(list) ? list.length : 0
        this.seen.set(c.id, { type: c.type, first: this.seen.get(c.id)?.first ?? now, now })
      }
      const counts: ChatCounts = {}
      for (const { type, first, now } of this.seen.values()) { const t = (counts[type] ??= { first: 0, now: 0 }); t.first += first; t.now += now }
      if (this.on) this.keep({ at: Date.now(), checks, counts })
    } catch { /* The client may be closed or busy. Try again later. */ }
    if (this.on) this.timer = setTimeout(() => void this.look(checks + 1), this.every)
  }
}
