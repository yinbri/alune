import type { Card, ChatEvent, Message, View } from '../shared/types'
import type { AiProvider } from './ai/provider'
import type { Store } from './store'
import { describe } from './tools/cards'
import type { Facts } from './tools/facts'

const REMEMBER = 10
/** Speech recognition doesn't know League's names, so "Ari" and "Zonyas" are common. */
const SPOKEN = 'The question below was spoken and written down by speech recognition, so names of champions, items and abilities may be misspelled. Read each as the closest League name, going by the game data above when there is any. Don\'t mention the spelling.'
/** Earlier messages as plain text, for when the AI has to pick a chat back up. */
const transcript = (messages: Message[]) => messages.slice(-REMEMBER).map((m) => `${m.role === 'user' ? 'Player' : 'You'}: ${m.parts.map((p) => (p.kind === 'text' ? p.text : p.kind === 'card' ? `[card: ${describe(p.card)}]` : `[looked up ${p.name}; look it up again before using it]`)).join(' ')}`).join('\n').slice(-12_000)

/** Runs one question at a time, streams it to the window and saves the result. */
export class Chat {
  get busy(): boolean { return !!this.current }
  private current?: { id: string; message: Message; lastItem?: string }
  constructor(private store: Store, private ai: AiProvider, private emit: (e: ChatEvent) => void, private context: (view?: View) => Promise<string | null>) {}

  show = (card: Card) => {
    if (!this.current) return
    this.current.message.parts.push({ kind: 'card', card })
    this.current.lastItem = undefined
    this.emit({ conversationId: this.current.id, type: 'card', card })
  }

  save = ({ name, data }: Facts) => {
    if (!this.current) return
    this.current.message.parts.push({ kind: 'data', name, data })
    this.current.lastItem = undefined
    this.emit({ conversationId: this.current.id, type: 'data', name, data })
  }

  async ask(id: string, text: string, view?: View, spoken = false): Promise<void> {
    if (this.current) throw new Error('Still answering the last question.')
    if (this.ai.status.state !== 'ready') throw new Error('Codex is not ready yet.')
    const history = transcript(this.store.messages(id))
    this.store.addMessage(id, { role: 'user', parts: [{ kind: 'text', text }] })
    const turn: NonNullable<Chat['current']> = { id, message: { role: 'assistant', parts: [] } }
    this.current = turn
    this.emit({ conversationId: id, type: 'start', question: text })
    // The AI sees the live game or draft and the open page with every question. Only the question itself is saved.
    let error: string | undefined
    try {
      const context = [await this.context(view), spoken && SPOKEN].filter(Boolean).join('\n\n')
      await this.ai.send({ threadId: this.store.threadId(id), history, text: context ? `${context}\n\nQUESTION: ${text}` : text }, (t) => this.store.setThread(id, t), (e) => {
        if (e.type === 'done') { error = e.error; return }
        if (e.type === 'text') {
          const last = turn.message.parts.at(-1)
          if (last?.kind === 'text' && turn.lastItem === e.itemId) last.text += e.delta
          else turn.message.parts.push({ kind: 'text', text: e.delta })
          turn.lastItem = e.itemId
        }
        this.emit({ conversationId: id, ...e })
      })
    } catch (e) { error = (e as Error).message }
    this.current = undefined
    if (error) turn.message.error = error
    this.store.addMessage(id, turn.message)
    this.emit({ conversationId: id, type: 'done', error })
  }
}
