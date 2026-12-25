import { contextBridge, ipcRenderer } from 'electron'
import type { CompanionApi } from '../shared/types'

const on = (channel: string) => (cb: (data: any) => void) => {
  const listener = (_e: unknown, data: unknown) => cb(data)
  ipcRenderer.on(channel, listener)
  return () => { ipcRenderer.off(channel, listener) }
}
const api: CompanionApi = {
  chooseModel: (choice) => ipcRenderer.invoke('choose-model', choice),
  aiStatus: () => ipcRenderer.invoke('ai-status'),
  reconnect: () => ipcRenderer.invoke('reconnect'),
  ask: (id, text, view) => ipcRenderer.invoke('ask', id, text, view),
  stop: () => ipcRenderer.invoke('stop'),
  conversations: () => ipcRenderer.invoke('conversations'),
  messages: (id) => ipcRenderer.invoke('messages', id),
  remove: (id) => ipcRenderer.invoke('remove', id),
  pictures: () => ipcRenderer.invoke('pictures'),
  riftMap: () => ipcRenderer.invoke('rift-map'),
  profile: () => ipcRenderer.invoke('profile'),
  linkAccount: (riotId, region) => ipcRenderer.invoke('link-account', riotId, region),
  unlinkAccount: () => ipcRenderer.invoke('unlink-account'),
  refreshAccount: () => ipcRenderer.invoke('refresh-account'),
  gameDetail: (id) => ipcRenderer.invoke('game-detail', id),
  gameTimeline: (id) => ipcRenderer.invoke('game-timeline', id),
  champions: () => ipcRenderer.invoke('champions'),
  championPage: (champion, role, rank) => ipcRenderer.invoke('champion-page', champion, role, rank),
  counterPicks: (champion, role) => ipcRenderer.invoke('counter-picks', champion, role),
  teammates: (champion, role, other) => ipcRenderer.invoke('teammates', champion, role, other),
  versus: (champion, opponent, role) => ipcRenderer.invoke('versus', champion, opponent, role),
  tierList: (role) => ipcRenderer.invoke('tier-list', role),
  game: () => ipcRenderer.invoke('game'),
  champSelect: () => ipcRenderer.invoke('champ-select'),
  arena: () => ipcRenderer.invoke('arena'),
  augments: () => ipcRenderer.invoke('augments'),
  myAugments: () => ipcRenderer.invoke('my-augments'),
  setMyAugments: (names) => ipcRenderer.invoke('set-my-augments', names),
  chooseOpponent: (champion) => ipcRenderer.invoke('choose-opponent', champion),
  rulesStatus: () => ipcRenderer.invoke('rules-status'),
  proposeRules: () => ipcRenderer.invoke('propose-rules'),
  approveRules: () => ipcRenderer.invoke('approve-rules'),
  importRunes: (runes) => ipcRenderer.invoke('import-runes', runes),
  importItems: (items) => ipcRenderer.invoke('import-items', items),
  overlayState: () => ipcRenderer.invoke('overlay-state'),
  overlayAct: (action) => ipcRenderer.invoke('overlay-act', action),
  overlayAsk: (question) => ipcRenderer.invoke('overlay-ask', question),
  overlayButtons: (at) => ipcRenderer.invoke('overlay-buttons', at),
  overlayOn: () => ipcRenderer.invoke('overlay-on'),
  setOverlayOn: (on) => ipcRenderer.invoke('set-overlay-on', on),
  windowTheme: (theme) => ipcRenderer.invoke('window-theme', theme),
  onProfile: on('profile'),
  onGame: on('game'),
  onChampSelect: on('champ-select'),
  onArena: on('arena'),
  onOverlay: on('overlay'),
  onChat: on('chat'),
  onAiStatus: on('ai-status'),
}
contextBridge.exposeInMainWorld('companion', api)
