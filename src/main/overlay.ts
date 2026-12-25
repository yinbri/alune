import { randomUUID } from 'node:crypto'
import { BrowserWindow, globalShortcut, type Rectangle, screen } from 'electron'
import { type Hotkey, LIVE_QUESTIONS, type OverlayAction, type OverlayState, VOICE_KEY } from '../shared/types'
import { place, WIDTH } from './overlay-place'

const TYPE = 'Control+Shift+Space'
const HIDE = 'Control+Shift+H'
const VOICE = VOICE_KEY.replace('Ctrl', 'Control')

/** What's remembered between games. */
export interface OverlayPrefs { on: boolean; mini: boolean; at: { x: number; y: number } | null }
const PREFS: OverlayPrefs = { on: true, mini: false, at: null }

/**
 * A see-through window above League, with its own keys. It is an ordinary
 * always-on-top window: nothing is injected into the game. Clicks pass through
 * it, except on its own buttons and while you're typing. League must be in
 * borderless mode.
 */
export class Overlay {
  private win?: BrowserWindow
  private state: OverlayState = { typing: false, mini: false, conversationId: '', hotkeys: [] }
  private prefs: OverlayPrefs
  private playing = false
  private questions: readonly (readonly [label: string, question: string])[] = LIVE_QUESTIONS.rift
  /** The parts that take clicks, as the page last reported them. */
  private buttons: Rectangle[] = []
  private clickable = false
  private watch?: NodeJS.Timeout
  private drag?: NodeJS.Timeout

  constructor(private load: (w: BrowserWindow) => void, private preload: string, private ask: (conversationId: string, question: string) => void, private saved: { load(): OverlayPrefs | null; save(p: OverlayPrefs): void }) {
    this.prefs = { ...PREFS, ...saved.load() }
  }

  current(): OverlayState { return this.state }
  get on(): boolean { return this.prefs.on }
  send(channel: string, data: unknown): void { if (this.win && !this.win.isDestroyed()) this.win.webContents.send(channel, data) }
  owns(contentsId: number): boolean { return !!this.win && !this.win.isDestroyed() && this.win.webContents.id === contentsId }

  private keep(p: Partial<OverlayPrefs>) { this.prefs = { ...this.prefs, ...p }; this.saved.save(this.prefs) }
  /** Turns the overlay on or off for good. Off, it never opens and takes no keys. */
  setOn(on: boolean): void {
    this.keep({ on })
    if (!on) this.shut()
    else if (this.win) this.win.showInactive()
    else if (this.playing) this.show()
  }

  open(arena = false): void { this.playing = true; this.questions = arena ? LIVE_QUESTIONS.arena : LIVE_QUESTIONS.rift; if (this.prefs.on) this.show() }
  close(): void { this.playing = false; this.shut() }

  private bounds(at = this.prefs.at): Rectangle {
    const { workArea: a } = at ? screen.getDisplayNearestPoint(at) : screen.getPrimaryDisplay()
    return place(at ?? { x: a.x + a.width - WIDTH - 12, y: a.y + a.height * 0.12 }, a, this.prefs.mini)
  }

  private show(): void {
    if (this.win) return
    const win = new BrowserWindow({
      ...this.bounds(), transparent: true, frame: false, resizable: false, skipTaskbar: true, focusable: false, show: false, hasShadow: false, title: 'League Companion overlay',
      webPreferences: { preload: this.preload, sandbox: true },
    })
    this.win = win
    this.clickable = false
    this.buttons = []
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setIgnoreMouseEvents(true)
    win.on('closed', () => { if (this.win === win) { this.win = undefined; this.stopTimers(); this.releaseKeys() } })
    win.once('ready-to-show', () => win.showInactive())
    this.load(win)
    this.state = { typing: false, mini: this.prefs.mini, conversationId: randomUUID(), hotkeys: this.takeKeys() }
    // Looking at where the pointer is now and then avoids hooking the mouse, which could slow the game's input.
    this.watch = setInterval(() => this.checkPointer(), 80)
  }

  private shut(): void {
    this.stopTimers()
    this.releaseKeys()
    this.win?.destroy()
    this.win = undefined
  }
  private stopTimers() { clearInterval(this.watch); this.drop() }

  setButtons(list: Rectangle[]): void { this.buttons = list }
  private checkPointer() {
    const win = this.win
    if (!win || win.isDestroyed() || !win.isVisible() || this.drag) return
    const p = screen.getCursorScreenPoint(), b = win.getBounds()
    const over = this.buttons.some((r) => p.x >= b.x + r.x && p.x < b.x + r.x + r.width && p.y >= b.y + r.y && p.y < b.y + r.y + r.height)
    this.setClickable(this.state.typing || over)
  }
  private setClickable(on: boolean) {
    if (on === this.clickable) return
    this.clickable = on
    this.win?.setIgnoreMouseEvents(!on)
  }

  act(a: OverlayAction): void {
    if (a === 'hide') this.hide()
    else if (a === 'type') this.setTyping(true)
    else if (a === 'done') this.setTyping(false)
    else if (a === 'mini') this.setMini(!this.prefs.mini)
    else if (a === 'grab') this.grab()
    else this.drop()
  }
  private setMini(mini: boolean) {
    if (mini) this.setTyping(false)
    this.keep({ mini })
    this.win?.setBounds(this.bounds())
    this.state = { ...this.state, mini }
    this.send('overlay', this.state)
  }
  private grab() {
    const win = this.win
    if (!win || this.drag) return
    const from = screen.getCursorScreenPoint(), b = win.getBounds()
    this.drag = setInterval(() => {
      if (win.isDestroyed()) return this.drop()
      const p = screen.getCursorScreenPoint()
      const at = { x: b.x + p.x - from.x, y: b.y + p.y - from.y }
      win.setBounds(place(at, screen.getDisplayNearestPoint(p).workArea, this.prefs.mini))
    }, 16)
  }
  private drop() {
    if (!this.drag) return
    clearInterval(this.drag)
    this.drag = undefined
    if (this.win && !this.win.isDestroyed()) { const { x, y } = this.win.getBounds(); this.keep({ at: { x, y } }) }
  }

  private hide() {
    if (this.win?.isVisible()) { this.setTyping(false); this.win.hide() } else this.win?.showInactive()
  }

  private setTyping(typing: boolean): void {
    const win = this.win
    if (!win || this.state.typing === typing) return
    if (typing && this.prefs.mini) this.setMini(false)
    this.state = { ...this.state, typing }
    win.setFocusable(typing)
    this.setClickable(typing)
    if (typing) { win.show(); win.focus() } else {
      // Hiding for a moment makes Windows hand the keyboard back to League.
      win.hide()
      win.showInactive()
      win.setAlwaysOnTop(true, 'screen-saver')
    }
    this.send('overlay', this.state)
  }

  /** Keys are only taken during a game. Any that another app already owns are left out of the list. */
  private takeKeys(): Hotkey[] {
    const keys: Hotkey[] = []
    const add = (accelerator: string, label: string, run: () => void) => {
      if (globalShortcut.register(accelerator, run)) keys.push({ keys: accelerator.replace('Control', 'Ctrl'), label })
    }
    this.questions.forEach(([label], i) => add(`Control+Shift+${i + 1}`, label, () => this.quick(i)))
    add(TYPE, 'Type', () => this.setTyping(!this.state.typing))
    add(HIDE, 'Hide', () => this.hide())
    add(VOICE, 'Voice', () => this.voice())
    return keys
  }
  /** Asks one of the ready-made questions, from its key or its button. */
  quick(i: number): void {
    const q = this.questions[i]?.[1]
    if (!q || !this.win) return
    if (this.prefs.mini) this.setMini(false)
    if (!this.win.isVisible()) this.win.showInactive()
    this.ask(this.state.conversationId, q)
  }
  /** Starts recording, or stops and sends. The page does the recording, so League keeps the keyboard. */
  private voice(): void {
    if (!this.win) return
    // The small bar has no room for what you said or the answer.
    if (this.prefs.mini) this.setMini(false)
    if (!this.win.isVisible()) this.win.showInactive()
    this.send('voice-key', null)
  }
  private releaseKeys() { for (const k of [...this.questions.map((_, i) => `Control+Shift+${i + 1}`), TYPE, HIDE, VOICE]) globalShortcut.unregister(k) }
}
