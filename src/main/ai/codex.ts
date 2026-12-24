import { type ChildProcess, spawn } from 'node:child_process'
import fs from 'node:fs'
import readline from 'node:readline'
import type { AiStatus, Choice, Model } from '../../shared/types'
import type { ToolServer } from '../tools/server'
import type { AiEvent, AiProvider } from './provider'

/** Every built-in ability that isn't needed to talk about League is switched off. */
const DISABLED = ['shell_tool', 'unified_exec', 'apps', 'plugins', 'hooks', 'multi_agent', 'browser_use', 'computer_use', 'in_app_browser', 'image_generation', 'view_image', 'goals', 'tool_suggest', 'sleep_tool']
/** The newest Sol on medium, until you pick something else. Codex lists the newest models first. */
const isStandard = (m: { id: string }) => m.id.endsWith('-sol')
const EFFORT = 'medium'
/** "Persistent" is for jobs that run on by themselves, which a chat answer isn't. */
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max', 'ultra']
const SLOW = ['xhigh', 'max', 'ultra']
/** What Codex calls its faster, costlier service. */
const FAST = 'priority'
const TOKEN_VAR = 'LEAGUE_COMPANION_TOOL_TOKEN'

interface Options { workspace: string; tools: ToolServer; toolStatus(name: string): string | undefined; instructions(): string; onStatus(s: AiStatus): void; choice: { load(): Choice | null; save(c: Choice | null): void } }
interface Turn { threadId: string; turnId?: string; onEvent(e: AiEvent): void; finish(error?: string): void }

export class CodexProvider implements AiProvider {
  status: AiStatus = { state: 'starting' }
  private child?: ChildProcess
  private nextId = 0
  private waiting = new Map<number, { resolve(v: any): void; reject(e: Error): void }>()
  private loaded = new Set<string>()
  private turn?: Turn
  private models: Model[] = []
  private standard: Choice = { model: '', effort: EFFORT, fast: false }
  private stopping = false
  /** Tools you've connected to Codex yourself. They stay off in this app. */
  private yourTools: string[] = []

  constructor(private opts: Options) {}

  private setStatus(s: AiStatus) { this.status = s; this.opts.onStatus(s) }

  async start(): Promise<void> {
    this.setStatus({ state: 'starting' })
    fs.mkdirSync(this.opts.workspace, { recursive: true })
    const child = spawn('codex', ['app-server', ...DISABLED.flatMap((f) => ['--disable', f])], {
      cwd: this.opts.workspace, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
      shell: process.platform === 'win32', // npm installs codex as a .cmd file; arguments above are constants
      env: { ...process.env, [TOKEN_VAR]: this.opts.tools.token },
    })
    this.child = child
    this.loaded.clear()
    let stderr = ''
    child.stderr!.on('data', (d) => { stderr = (stderr + d).slice(-2000) })
    child.stdin!.on('error', () => {})
    const died = (why: string) => {
      if (this.child !== child) return
      this.child = undefined
      for (const w of this.waiting.values()) w.reject(new Error(why))
      this.waiting.clear()
      this.turn?.finish(why)
      if (!this.stopping) this.setStatus({ state: 'error', detail: why })
    }
    child.on('error', (e) => died(`Codex could not start: ${e.message}`))
    child.on('exit', () => died(/not recognized|not found/i.test(stderr) ? 'Codex is not installed. Run: npm i -g @openai/codex' : 'Codex stopped unexpectedly.'))
    readline.createInterface({ input: child.stdout! }).on('line', (l) => this.receive(l))

    try {
      await this.call('initialize', { clientInfo: { name: 'league_companion', title: 'League Companion', version: '0.1.0' }, capabilities: { experimentalApi: false } })
      this.write({ method: 'initialized' })
      this.yourTools = Object.keys((await this.call('config/read', {})).config.mcp_servers ?? {})
      await this.refreshAccount()
    } catch (e) {
      if (this.status.state !== 'error') this.setStatus({ state: 'error', detail: (e as Error).message })
    }
  }

  private async refreshAccount() {
    const { account } = await this.call('account/read', { refreshToken: false })
    if (!account) return this.setStatus({ state: 'signed-out' })
    const { data } = await this.call('model/list', {})
    this.models = data.filter((m: any) => !m.hidden).map((m: any): Model => ({
      id: m.id, name: m.displayName.replace(/-(?=[A-Z][a-z])/, ' '),
      efforts: EFFORTS.filter((e) => m.supportedReasoningEfforts.some((r: any) => r.reasoningEffort === e)), fast: !!m.serviceTiers?.some((t: any) => t.id === FAST),
    }))
    const usual = this.models.find(isStandard) ?? this.models.find((m) => data.some((d: any) => d.id === m.id && d.isDefault)) ?? this.models[0]
    this.standard = this.fit({ model: usual?.id ?? '', effort: EFFORT, fast: false })
    this.ready()
  }
  private ready() { this.setStatus({ state: 'ready', picker: { models: this.models, choice: this.choice(), standard: this.standard } }) }
  /** Models differ in what they offer, and one you picked can be retired. */
  private fit(c: Choice): Choice {
    const m = this.models.find((x) => x.id === c.model)
    return m ? { model: m.id, effort: m.efforts.includes(c.effort) ? c.effort : m.efforts.includes(EFFORT) ? EFFORT : (m.efforts.at(-1) ?? EFFORT), fast: c.fast && m.fast } : this.standard
  }
  private choice(): Choice { const c = this.opts.choice.load(); return c ? this.fit(c) : this.standard }
  choose(c: Choice | null): void {
    this.opts.choice.save(c && this.fit(c))
    if (this.status.state === 'ready') this.ready()
  }

  /** Starts Codex again, so a login made since then is picked up. */
  async reconnect(): Promise<void> {
    const old = this.child
    this.child = undefined
    old?.stdin?.end()
    this.turn?.finish('Codex was restarted.')
    await this.start()
  }

  private write(msg: object) { this.child?.stdin?.write(`${JSON.stringify(msg)}\n`) }
  private call(method: string, params: object): Promise<any> {
    if (!this.child) return Promise.reject(new Error('Codex is not running.'))
    const id = ++this.nextId
    return new Promise((resolve, reject) => { this.waiting.set(id, { resolve, reject }); this.write({ id, method, params }) })
  }

  private receive(line: string) {
    let m: any
    try { m = JSON.parse(line) } catch { return }
    if (m.id !== undefined && m.method) {
      // Codex is asking for permission or input. This app never grants any.
      return this.write({ id: m.id, error: { code: -32000, message: 'Not allowed in this app' } })
    }
    if (m.id !== undefined) {
      const w = this.waiting.get(m.id)
      this.waiting.delete(m.id)
      return m.error ? w?.reject(new Error(m.error.message)) : w?.resolve(m.result)
    }
    this.notified(m.method, m.params ?? {})
  }

  private notified(method: string, p: any) {
    const t = this.turn
    if (!t || p.threadId !== t.threadId) return
    if (method === 'turn/started') t.turnId = p.turn.id
    else if (method === 'item/agentMessage/delta') t.onEvent({ type: 'text', itemId: p.itemId, delta: p.delta })
    else if (method === 'item/started') {
      const text = p.item.type === 'mcpToolCall' ? this.opts.toolStatus(p.item.tool) : p.item.type === 'webSearch' ? 'Searching the web' : undefined
      if (text) t.onEvent({ type: 'status', text })
    } else if (method === 'turn/completed') t.finish(p.turn.status === 'failed' ? (p.turn.error?.message ?? 'Codex could not answer.') : undefined)
  }

  /**
   * Uses your normal Codex login, but none of your other Codex setup. Threads are
   * ephemeral so they don't show up in your Codex history.
   */
  private threadSettings(baseInstructions: string, web: 'live' | 'disabled', tools: object) {
    return {
      cwd: this.opts.workspace, approvalPolicy: 'never', sandbox: 'read-only', ephemeral: true, baseInstructions, developerInstructions: '',
      config: {
        web_search: web, project_doc_max_bytes: 0, notify: [], include_environment_context: false, include_apps_instructions: false, include_permissions_instructions: false,
        skills: { include_instructions: false },
        mcp_servers: { ...Object.fromEntries(this.yourTools.map((name) => [name, { enabled: false }])), ...tools },
      },
    }
  }
  private chatSettings() {
    return this.threadSettings(this.opts.instructions(), 'live', { league: { url: this.opts.tools.url, bearer_token_env_var: TOKEN_VAR, default_tools_approval_mode: 'approve' } })
  }
  private async newThread(): Promise<string> {
    const { thread } = await this.call('thread/start', this.chatSettings())
    this.loaded.add(thread.id)
    return thread.id
  }

  async send(q: { threadId: string | null; history: string; text: string }, onThread: (id: string) => void, onEvent: (e: AiEvent) => void): Promise<void> {
    if (this.turn) throw new Error('Still answering the last question.')
    const known = q.threadId && this.loaded.has(q.threadId) ? q.threadId : null
    const threadId = known ?? await this.newThread()
    if (!known) onThread(threadId)
    // A new thread has no memory, so it gets the earlier messages with the question.
    await this.run(threadId, known || !q.history ? q.text : `EARLIER IN THIS CHAT\n${q.history}\n\n${q.text}`, onEvent)
  }

  async complete(prompt: string, schema: object): Promise<string> {
    if (this.turn) throw new Error('Still answering a question. Try again in a moment.')
    const { thread } = await this.call('thread/start', this.threadSettings('You edit reference text. Answer only with the requested JSON.', 'disabled', {}))
    let out = ''
    let item = ''
    let error: string | undefined
    await this.run(thread.id, prompt, (e) => {
      if (e.type === 'text') { out = e.itemId === item ? out + e.delta : e.delta; item = e.itemId }
      if (e.type === 'done') error = e.error
    }, schema)
    if (error) throw new Error(error)
    return out
  }

  private async run(threadId: string, text: string, onEvent: (e: AiEvent) => void, outputSchema?: object): Promise<void> {
    if (this.turn) throw new Error('Still answering the last question.')
    const { model, effort, fast } = this.choice()
    await new Promise<void>((resolve) => {
      let finished = false
      const finish = (error?: string) => {
        if (finished) return
        finished = true
        clearTimeout(timer)
        this.turn = undefined
        onEvent({ type: 'done', error })
        resolve()
      }
      const timer = setTimeout(() => { void this.interrupt(); finish('This took too long, so it was stopped.') }, SLOW.includes(effort) ? 600_000 : 180_000)
      this.turn = { threadId, onEvent, finish }
      this.call('turn/start', { threadId, input: [{ type: 'text', text, text_elements: [] }], effort, serviceTier: fast ? FAST : null, ...(outputSchema && { outputSchema }), ...(model && { model }) })
        .then((r) => { if (this.turn?.threadId === threadId) this.turn.turnId ??= r.turn?.id }, (e) => finish(e.message))
    })
  }

  async interrupt(): Promise<void> {
    const t = this.turn
    if (t?.turnId) await this.call('turn/interrupt', { threadId: t.threadId, turnId: t.turnId }).catch(() => {})
  }
  stop(): void { this.stopping = true; this.child?.stdin?.end() }
}
