import { randomUUID } from 'node:crypto'
import { BrowserWindow, globalShortcut, screen } from 'electron'
import type { Hotkey, OverlayState } from '../shared/types'

const QUESTIONS = ['What am I worth right now?', 'What should I buy next?', 'Can we fight right now?', "What's our plan for the next minute?"]
const TYPE = 'Control+Shift+Space'
const HIDE = 'Control+Shift+H'
const LABELS = ['Worth', 'Buy', 'Fight', 'Plan']

/**
 * A see-through window above League, with its own keys. It is an ordinary
 * always-on-top window: nothing is injected into the game. Clicks pass through
 * it unless you're typing. League must be in borderless mode.
 */
export class Overlay {
  private win?: BrowserWindow
  private state: OverlayState = { typing: false, conversationId: '', hotkeys: [] }

  constructor(private load: (w: BrowserWindow) => void, private preload: string, private ask: (conversationId: string, question: string) => void) {}

  current(): OverlayState { return this.state }
  send(channel: string, data: unknown): void { if (this.win && !this.win.isDestroyed()) this.win.webContents.send(channel, data) }
  owns(contentsId: number): boolean { return !!this.win && !this.win.isDestroyed() && this.win.webContents.id === contentsId }

  open(): void {
    if (this.win) return
    const { x, y, width, height } = screen.getPrimaryDisplay().workArea
    const w = 380
    const win = new BrowserWindow({
      x: x + width - w - 12, y: y + Math.round(height * 0.12), width: w, height: Math.min(640, Math.round(height * 0.6)),
      transparent: true, frame: false, resizable: false, skipTaskbar: true, focusable: false, show: false, hasShadow: false, title: 'League Companion overlay',
      webPreferences: { preload: this.preload, sandbox: true },
    })
    this.win = win
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setIgnoreMouseEvents(true)
    win.on('closed', () => { if (this.win === win) { this.win = undefined; this.releaseKeys() } })
    win.once('ready-to-show', () => win.showInactive())
    this.load(win)
    this.state = { typing: false, conversationId: randomUUID(), hotkeys: this.takeKeys() }
  }

  close(): void {
    this.releaseKeys()
    this.win?.destroy()
    this.win = undefined
  }

  setTyping(typing: boolean): void {
    const win = this.win
    if (!win || this.state.typing === typing) return
    this.state = { ...this.state, typing }
    win.setFocusable(typing)
    win.setIgnoreMouseEvents(!typing)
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
    QUESTIONS.forEach((q, i) => add(`Control+Shift+${i + 1}`, LABELS[i]!, () => { this.win?.showInactive(); this.ask(this.state.conversationId, q) }))
    add(TYPE, 'Type', () => this.setTyping(!this.state.typing))
    add(HIDE, 'Hide', () => { if (this.win?.isVisible()) { this.setTyping(false); this.win.hide() } else this.win?.showInactive() })
    return keys
  }
  private releaseKeys() { for (const k of [...QUESTIONS.map((_, i) => `Control+Shift+${i + 1}`), TYPE, HIDE]) globalShortcut.unregister(k) }
}
