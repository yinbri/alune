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
  profile: () => ipcRenderer.invoke('profile'),
  linkAccount: (riotId, region) => ipcRenderer.invoke('link-account', riotId, region),
  unlinkAccount: () => ipcRenderer.invoke('unlink-account'),
  refreshAccount: () => ipcRenderer.invoke('refresh-account'),
  gameDetail: (id) => ipcRenderer.invoke('game-detail', id),
  champions: () => ipcRenderer.invoke('champions'),
  championPage: (champion, role, rank) => ipcRenderer.invoke('champion-page', champion, role, rank),
  counterPicks: (champion, role) => ipcRenderer.invoke('counter-picks', champion, role),
  teammates: (champion, role, other) => ipcRenderer.invoke('teammates', champion, role, other),
  versus: (champion, opponent, role) => ipcRenderer.invoke('versus', champion, opponent, role),
  tierList: (role) => ipcRenderer.invoke('tier-list', role),
  game: () => ipcRenderer.invoke('game'),
  champSelect: () => ipcRenderer.invoke('champ-select'),
  chooseOpponent: (champion) => ipcRenderer.invoke('choose-opponent', champion),
  rulesStatus: () => ipcRenderer.invoke('rules-status'),
  proposeRules: () => ipcRenderer.invoke('propose-rules'),
  approveRules: () => ipcRenderer.invoke('approve-rules'),
  overlayState: () => ipcRenderer.invoke('overlay-state'),
  closeTyping: () => ipcRenderer.invoke('close-typing'),
  windowTheme: (theme) => ipcRenderer.invoke('window-theme', theme),
  onProfile: on('profile'),
  onGame: on('game'),
  onChampSelect: on('champ-select'),
  onOverlay: on('overlay'),
  onChat: on('chat'),
  onAiStatus: on('ai-status'),
}
contextBridge.exposeInMainWorld('companion', api)
