import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { app, BrowserWindow, ipcMain, nativeTheme, shell } from 'electron'
import { z } from 'zod'
import { CodexProvider } from './ai/codex'
import { instructions } from './ai/instructions'
import { Chat } from './chat'
import { DataDragon } from './data/ddragon'
import { GameData } from './data/cdragon'
import { ArenaData } from './data/arena'
import { Opgg } from './data/opgg'
import { Knowledge, publicPatch } from './knowledge'
import { PlayerProfile } from './league/profile'
import { ArenaWatch } from './league/arena'
import { ChampSelectHelper, champSelectText } from './league/champ-select'
import { LeagueClient } from './league/client'
import { ChatCheck } from './league/chat-check'
import { gameText } from './league/digest'
import { LiveGame } from './league/live'
import { Imports } from './league/imports'
import { Overlay, type OverlayPrefs } from './overlay'
import { OVERLAY_ACTIONS, RANKS, REGIONS, ROLES, TABS, type Choice, type View } from '../shared/types'
import { RiftMap } from './rift-map'
import { Store } from './store'
import { Cards } from './tools/cards'
import { startToolServer } from './tools/server'
import { createTools } from './tools/tools'
import { LONGEST, RATE, Transcriber } from './voice/transcriber'
import createVoiceWorker from './voice/worker?nodeWorker'

const home = process.env.LEAGUE_COMPANION_HOME ?? path.join(os.homedir(), '.league-companion')
app.setPath('userData', path.join(home, 'window'))
// Matches the desktop shortcut, so Windows shows them as one app in the taskbar.
app.setAppUserModelId('alune')
if (!app.requestSingleInstanceLock()) app.exit(0)

const preload = path.join(import.meta.dirname, '../preload/index.cjs')
let win: BrowserWindow | undefined
const openLink = (url: string) => { if (url.startsWith('https://')) void shell.openExternal(url) }

/** Loads the app's page and keeps the window from ever going anywhere else. */
function load(w: BrowserWindow, hash = '') {
  w.webContents.setWindowOpenHandler(({ url }) => { openLink(url); return { action: 'deny' } })
  w.webContents.on('will-navigate', (e, url) => { if (url !== w.webContents.getURL()) { e.preventDefault(); openLink(url) } })
  if (process.env.ELECTRON_RENDERER_URL) void w.loadURL(`${process.env.ELECTRON_RENDERER_URL}${hash && `#${hash}`}`)
  else void w.loadFile(path.join(import.meta.dirname, '../renderer/index.html'), hash ? { hash } : undefined)
}

/** Windows 11 22H2 and later can tint the window with your wallpaper (Mica). */
const glass = process.platform === 'win32' && Number(os.release().split('.')[2]) >= 22621
const sideColor = () => (glass ? '#00000000' : nativeTheme.shouldUseDarkColors ? '#1a1d1f' : '#f3f5f6')
/** The window buttons sit on the app's own top bar, so they share its colors. */
const buttons = () => ({ color: sideColor(), symbolColor: nativeTheme.shouldUseDarkColors ? '#f4f4f4' : '#1a1a1a', height: 34 })

function createWindow() {
  win = new BrowserWindow({
    icon: path.join(app.getAppPath(), process.env.ELECTRON_RENDERER_URL ? 'src/renderer/public' : 'out/renderer', 'icon.ico'),
    width: 1360, height: 860, minWidth: 420, minHeight: 480, backgroundColor: sideColor(), ...(glass && { backgroundMaterial: 'mica' as const }), autoHideMenuBar: true, title: 'Alune',
    titleBarStyle: 'hidden', titleBarOverlay: buttons(),
    webPreferences: { preload, sandbox: true },
  })
  // The overlay belongs to this window, so closing it closes the app.
  win.on('closed', () => app.quit())
  load(win)
}

app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus() })
app.on('window-all-closed', () => app.quit())

void app.whenReady().then(async () => {
  fs.mkdirSync(home, { recursive: true })
  const store = new Store(path.join(home, 'companion.sqlite'))
  const dd = new DataDragon(store)
  const gameData = new GameData(store, () => dd.patch())
  dd.details = (c) => gameData.kit(c)
  const opgg = new Opgg(store, dd)
  const cards = new Cards(dd, opgg)
  const arenaData = new ArenaData(store, dd)
  /** Told by the player, because League doesn't share them. Forgotten after the game. */
  let myAugments: string[] = []
  const knowledge = new Knowledge(path.join(app.getAppPath(), 'knowledge'), path.join(home, 'knowledge'))
  const livePatch = await dd.patch().catch(() => null)

  const send = (channel: string, data: unknown) => {
    if (win && !win.isDestroyed()) win.webContents.send(channel, data)
    overlay.send(channel, data)
  }
  const live = new LiveGame(dd, () => knowledge.rules, (g) => {
    chatCheck.playing(!!g)
    if (g) overlay.open(!!g.arena)
    else { myAugments = []; overlay.close(); profile.gameEnded() }
    send('game', g)
  })
  const profile = new PlayerProfile(store, dd, (p) => { send('profile', p); draft.again() })
  const draft = new ChampSelectHelper(dd, opgg, cards, (c) => send('champ-select', c), () => profile.current())
  const client = new LeagueClient((p) => draft.update(p))
  const arena = new ArenaWatch((a) => send('arena', a))
  const chatCheck = new ChatCheck((r) => store.save('chat-check', r))

  const tools = createTools(cards, dd, arenaData, (card) => chat.show(card), () => ({ game: live.current, rulesPatch: publicPatch(knowledge.rules.patch) }), profile, (f) => chat.save(f))
  const server = await startToolServer(tools)
  const ai = new CodexProvider({
    workspace: path.join(home, 'workspace'), tools: server, toolStatus: (n) => tools.find((t) => t.name === n)?.status, onStatus: (s) => send('ai-status', s),
    choice: { load: () => store.saved<Choice>('model'), save: (c) => (c ? store.save('model', c) : store.forget('model')) },
    instructions: () => instructions(knowledge.text(), livePatch ? publicPatch(livePatch) : 'unknown'),
  })
  const chat = new Chat(store, ai, (e) => send('chat', e), async (view) => {
    const now = live.current ? gameText(live.current, myAugments) : draft.current ? champSelectText(draft.current) : null
    return [now, view && (await onScreen(view))].filter(Boolean).join('\n\n') || null
  })
  const onScreen = async (v: View) => {
    if (v.tab === 'champions' && v.champion) return `ON SCREEN: the champion page for ${v.champion}${v.role ? ` ${v.role}` : ''}.`
    if (v.tab === 'tiers') return `ON SCREEN: the ${v.role ?? ''} tier list.`
    if (v.tab === 'matches' && v.game) return `ON SCREEN: one of the player's finished games. ${await profile.gameText(v.game)}`
    return null
  }
  const overlay = new Overlay((w) => load(w, 'overlay'), preload, (id, question) => {
    if (chat.busy) return
    chat.ask(id, question).catch((e: Error) => { overlay.send('chat', { conversationId: id, type: 'start', question }); overlay.send('chat', { conversationId: id, type: 'done', error: e.message }) })
  }, { load: () => store.saved<OverlayPrefs>('overlay'), save: (p) => store.save('overlay', p) })

  const id = z.uuid()
  ipcMain.handle('ai-status', () => ai.status)
  ipcMain.handle('choose-model', (_e, c) => ai.choose(z.object({ model: z.string(), effort: z.string(), fast: z.boolean() }).nullable().parse(c)))
  ipcMain.handle('reconnect', () => ai.reconnect())
  const champion = z.string().min(1).max(40)
  const role = z.enum(ROLES)
  const view = z.object({ tab: z.enum(TABS), champion: champion.optional(), role: role.optional(), game: z.number().int().optional() })
  ipcMain.handle('ask', (_e, c, text, v, spoken) => chat.ask(id.parse(c), z.string().trim().min(1).max(4000).parse(text), view.optional().parse(v), z.boolean().optional().parse(spoken)))
  // The model is fetched once, then kept beside the app's other data.
  const voice = new Transcriber(() => createVoiceWorker({ workerData: { folder: path.join(home, 'voice') } }), (share) => send('voice-loading', share))
  ipcMain.handle('voice-warm', () => voice.warm())
  ipcMain.handle('transcribe', (_e, pcm) => voice.transcribe(z.instanceof(Float32Array).refine((p) => p.length <= (LONGEST + 5) * RATE).parse(pcm)))
  ipcMain.handle('pictures', () => cards.pictures())
  const riftMap = new RiftMap(path.join(home, 'rift'), path.join(import.meta.dirname, '../preload/painter.cjs'), () => !!live.current)
  ipcMain.handle('rift-map', () => riftMap.get())
  ipcMain.handle('profile', () => profile.current())
  ipcMain.handle('link-account', (_e, r, region) => profile.link(z.string().max(60).parse(r), z.enum(REGIONS).parse(region)))
  ipcMain.handle('unlink-account', () => profile.unlink())
  ipcMain.handle('refresh-account', () => profile.refresh())
  ipcMain.handle('game-detail', (_e, g) => profile.detail(z.number().int().parse(g)))
  ipcMain.handle('game-timeline', (_e, g) => profile.timeline(z.number().int().parse(g)))
  ipcMain.handle('champions', () => cards.championList())
  ipcMain.handle('champion-page', (_e, c, r, rank) => cards.championPage(champion.parse(c), role.optional().parse(r), z.enum(RANKS).optional().parse(rank)))
  ipcMain.handle('counter-picks', (_e, c, r) => cards.counterPicks(champion.parse(c), role.parse(r)))
  ipcMain.handle('teammates', (_e, c, r, o) => cards.teammates(champion.parse(c), role.parse(r), role.parse(o)))
  ipcMain.handle('versus', (_e, c, o, r) => Promise.all([cards.matchup(champion.parse(c), champion.parse(o), role.parse(r)), cards.build(champion.parse(c), role.parse(r), champion.parse(o))]))
  ipcMain.handle('deep-stats', (_e, c, r, o) => cards.deep(champion.parse(c), role.parse(r), champion.optional().parse(o)))
  ipcMain.handle('ladder-games', (_e, c, region) => cards.ladderGames(champion.parse(c), z.enum(REGIONS).parse(region)))
  ipcMain.handle('tier-list', (_e, r) => cards.tierList(role.parse(r), 100))
  ipcMain.handle('stop', () => ai.interrupt())
  ipcMain.handle('conversations', () => store.conversations())
  ipcMain.handle('messages', (_e, c) => store.messages(id.parse(c)))
  ipcMain.handle('remove', (_e, c) => store.remove(id.parse(c)))
  ipcMain.handle('game', () => live.current)
  ipcMain.handle('champ-select', () => draft.current)
  ipcMain.handle('arena', () => arena.current)
  ipcMain.handle('augments', () => arenaData.augments())
  ipcMain.handle('my-augments', () => myAugments)
  ipcMain.handle('set-my-augments', (_e, l) => { myAugments = z.array(z.string().min(1).max(60)).max(12).parse(l) })
  ipcMain.handle('choose-opponent', (_e, name) => draft.choose(z.string().max(40).parse(name)))
  ipcMain.handle('rules-status', () => ({ rules: publicPatch(knowledge.rules.patch), live: livePatch && publicPatch(livePatch), outdated: !!livePatch && livePatch !== knowledge.rules.patch }))
  ipcMain.handle('propose-rules', () => {
    if (!livePatch) throw new Error("Couldn't check the live patch. Restart the app when you're online.")
    return knowledge.propose(livePatch, (prompt, schema) => ai.complete(prompt, schema))
  })
  ipcMain.handle('approve-rules', () => knowledge.approve())
  const imports = new Imports(dd)
  const num = z.number().int().positive(), name = z.string().min(1).max(80)
  ipcMain.handle('import-runes', (_e, r) => imports.runes(z.object({ title: name, primary: num, secondary: num, runes: z.array(num).max(6), shards: z.array(num).max(3) }).parse(r)))
  ipcMain.handle('import-items', (_e, s) => imports.items(z.object({ champion, title: name, blocks: z.array(z.object({ title: name, items: z.array(num).max(20) })).max(12) }).parse(s)))
  ipcMain.handle('overlay-state', () => overlay.current())
  ipcMain.handle('overlay-act', (_e, a) => overlay.act(z.enum(OVERLAY_ACTIONS).parse(a)))
  ipcMain.handle('overlay-ask', (_e, q) => overlay.quick(z.number().int().min(0).max(3).parse(q)))
  const spot = z.number().min(-5000).max(5000)
  ipcMain.handle('overlay-buttons', (_e, l) => overlay.setButtons(z.array(z.object({ x: spot, y: spot, width: spot, height: spot })).max(20).parse(l)))
  ipcMain.handle('overlay-on', () => overlay.on)
  ipcMain.handle('set-overlay-on', (_e, on) => overlay.setOn(z.boolean().parse(on)))

  ipcMain.handle('window-theme', (_e, theme) => { nativeTheme.themeSource = z.enum(['system', 'light', 'dark']).parse(theme); return glass })
  nativeTheme.on('updated', () => { if (win && !win.isDestroyed()) { win.setTitleBarOverlay(buttons()); win.setBackgroundColor(sideColor()) } })

  createWindow()
  void ai.start()
  live.start()
  client.start()
  arena.start()
  profile.start()
  app.on('will-quit', () => { live.stop(); client.stop(); arena.stop(); chatCheck.playing(false); profile.stop(); overlay.close(); voice.stop(); ai.stop(); server.close(); store.close() })
}).catch((e) => { console.error(e); app.exit(1) })
