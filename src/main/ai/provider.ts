import type { AiStatus, Choice } from '../../shared/types'

export type AiEvent =
  | { type: 'text'; itemId: string; delta: string }
  | { type: 'status'; text: string }
  | { type: 'done'; error?: string }

/** Everything the app needs from an AI backend. Codex today, others can be added behind it. */
export interface AiProvider {
  status: AiStatus
  start(): Promise<void>
  /** Starts the AI again, to pick up a new login. */
  reconnect(): Promise<void>
  /** Runs one question to completion and returns the thread it ran on. */
  choose(choice: Choice | null): void
  send(q: { threadId: string | null; history: string; text: string }, onThread: (id: string) => void, onEvent: (e: AiEvent) => void): Promise<void>
  /** Answers one prompt as JSON in a separate thread with no tools or web access. */
  complete(prompt: string, schema: object): Promise<string>
  interrupt(): Promise<void>
  stop(): void
}
