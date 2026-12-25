import type { Piece } from '../../../shared/jsx'
import runtime from './runtime.js?raw'

export interface El { t: string; k: string; p: Record<string, unknown>; c: Out[] }
export type Out = string | { n: number; key?: string } | El
export interface Reply { tree?: Out[]; errors?: string[]; error?: string }

/** Longer than any layout should ever need. Past this it's stuck, and gets shut down. */
const PATIENCE = 3000

/** Runs one answer's code in a locked-down frame. What comes back is only a description of what to draw. */
export class Sandbox {
  private frame = document.createElement('iframe')
  private ready = false
  private busy = false
  private timer?: ReturnType<typeof setTimeout>
  private next?: { pieces: Piece[]; data?: unknown }
  private calls: { call: string; args: unknown[] }[] = []

  constructor(private onReply: (r: Reply) => void, private onStuck: () => void) {
    this.frame.setAttribute('sandbox', 'allow-scripts')
    this.frame.hidden = true
    this.frame.title = 'Answer layout'
    this.frame.src = new URL('sandbox.html', location.href).href
    addEventListener('message', this.hear)
    document.body.append(this.frame)
  }
  run(pieces: Piece[], data?: unknown) { this.next = { pieces, data: data ?? this.next?.data }; this.pump() }
  call(name: string, ...args: unknown[]) { this.calls.push({ call: name, args }); this.pump() }
  close() { clearTimeout(this.timer); removeEventListener('message', this.hear); this.frame.remove() }

  private hear = (e: MessageEvent) => {
    if (e.source !== this.frame.contentWindow) return
    if (e.data.ready) { this.ready = true; this.send({ start: runtime }); return this.pump() }
    if (!this.busy || typeof e.data.reply !== 'string') return
    this.busy = false
    clearTimeout(this.timer)
    let reply: Reply
    try { reply = JSON.parse(e.data.reply) } catch { reply = { error: 'The layout could not be read.' } }
    this.onReply(reply)
    this.pump()
  }
  private send(m: object) { this.frame.contentWindow?.postMessage(m, '*') }
  /** One request at a time. While one runs, only the newest version of the answer is kept. */
  private pump() {
    if (!this.ready || this.busy) return
    const m = this.next ?? this.calls.shift()
    if (!m) return
    this.next = undefined
    this.busy = true
    this.timer = setTimeout(() => { this.close(); this.onStuck() }, PATIENCE)
    this.send(m)
  }
}
