import { DatabaseSync } from 'node:sqlite'
import type { Conversation, Message } from '../shared/types'

export class Store {
  private db: DatabaseSync
  constructor(file: string) {
    this.db = new DatabaseSync(file)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, saved_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, title TEXT NOT NULL, thread_id TEXT, updated_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, conversation_id TEXT NOT NULL, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS games (id INTEGER NOT NULL, player TEXT NOT NULL, played_at INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (player, id));
      CREATE INDEX IF NOT EXISTS messages_by_conversation ON messages (conversation_id, id);`)
  }

  /** Returns a fresh cached value, or loads one. If loading fails, falls back to a stale copy. */
  async cached<T>(key: string, maxAgeMs: number, load: () => Promise<T>): Promise<T> {
    const row = this.db.prepare('SELECT value, saved_at FROM cache WHERE key = ?').get(key) as { value: string; saved_at: number } | undefined
    if (row && Date.now() - row.saved_at < maxAgeMs) return JSON.parse(row.value)
    try {
      const value = await load()
      this.db.prepare('INSERT OR REPLACE INTO cache VALUES (?, ?, ?)').run(key, JSON.stringify(value), Date.now())
      return value
    } catch (e) {
      if (row) return JSON.parse(row.value)
      throw e
    }
  }

  hasGame(player: string, id: number): boolean { return !!this.db.prepare('SELECT 1 FROM games WHERE player = ? AND id = ?').get(player, id) }
  addGame(player: string, id: number, playedAt: number, body: unknown): void {
    this.db.prepare('INSERT OR REPLACE INTO games VALUES (?, ?, ?, ?)').run(id, player, playedAt, JSON.stringify(body))
  }
  games(player: string, limit = 200): unknown[] {
    return (this.db.prepare('SELECT body FROM games WHERE player = ? ORDER BY played_at DESC LIMIT ?').all(player, limit) as { body: string }[]).map((r) => JSON.parse(r.body))
  }
  moveGames(from: string, to: string): void { this.db.prepare('UPDATE OR IGNORE games SET player = ? WHERE player = ?').run(to, from) }
  /** Small settings and last-known values that never expire. */
  saved<T>(key: string): T | null {
    const row = this.db.prepare('SELECT value FROM cache WHERE key = ?').get(key) as { value: string } | undefined
    return row ? JSON.parse(row.value) : null
  }
  save(key: string, value: unknown): void { this.db.prepare('INSERT OR REPLACE INTO cache VALUES (?, ?, ?)').run(key, JSON.stringify(value), Date.now()) }

  forget(key: string): void { this.db.prepare('DELETE FROM cache WHERE key = ?').run(key) }

  conversations(): Conversation[] {
    return this.db.prepare('SELECT id, title, updated_at AS updatedAt FROM conversations ORDER BY updated_at DESC LIMIT 100').all() as unknown as Conversation[]
  }
  threadId(id: string): string | null {
    const row = this.db.prepare('SELECT thread_id FROM conversations WHERE id = ?').get(id) as { thread_id: string | null } | undefined
    return row?.thread_id ?? null
  }
  setThread(id: string, threadId: string): void {
    this.db.prepare('UPDATE conversations SET thread_id = ? WHERE id = ?').run(threadId, id)
  }
  messages(id: string): Message[] {
    return (this.db.prepare('SELECT body FROM messages WHERE conversation_id = ? ORDER BY id').all(id) as { body: string }[]).map((r) => JSON.parse(r.body))
  }
  addMessage(id: string, message: Message): void {
    const first = message.parts.find((p) => p.kind === 'text')
    this.db.prepare('INSERT INTO conversations VALUES (?, ?, NULL, ?) ON CONFLICT (id) DO UPDATE SET updated_at = excluded.updated_at')
      .run(id, first?.kind === 'text' ? first.text.slice(0, 80) : 'New chat', Date.now())
    this.db.prepare('INSERT INTO messages (conversation_id, body) VALUES (?, ?)').run(id, JSON.stringify(message))
  }
  remove(id: string): void {
    this.db.prepare('DELETE FROM messages WHERE conversation_id = ?').run(id)
    this.db.prepare('DELETE FROM conversations WHERE id = ?').run(id)
  }
  close(): void { this.db.close() }
}
