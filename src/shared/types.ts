export const ROLES = ['top', 'jungle', 'mid', 'adc', 'support'] as const
export type Role = (typeof ROLES)[number]

export interface Icon { name: string; icon: string }
export interface Rate { winRate: number; games: number }
export interface Meta { patch: string; source: string }
export interface ItemSet extends Rate { items: Icon[]; pickRate: number }
/** OP.GG's rank groups. Its tier lists and matchups only come for Emerald and above. */
export const RANKS = ['emerald_plus', 'all', 'challenger', 'grandmaster', 'master_plus', 'master', 'diamond_plus', 'diamond', 'emerald', 'platinum_plus', 'platinum', 'gold_plus', 'gold', 'silver', 'bronze', 'iron'] as const
export type RankGroup = (typeof RANKS)[number]
/** A champion in one role's tier list. The optional parts are missing from cards saved by older versions. */
export interface TierRow extends Icon, Rate { pickRate: number; banRate: number; tier: number; kda?: number; /** Places gained since last patch. */ moved?: number }
export interface RuneChoice extends Icon { on: boolean }
export interface RuneIds { primary: number; secondary: number; runes: number[]; shards: number[] }
export interface RunesToImport extends RuneIds { title: string }
export interface ItemsToImport { champion: string; title: string; blocks: { title: string; items: number[] }[] }
export interface RunePage { trees: { name: string; icon: string; rows: RuneChoice[][] }[]; shards: RuneChoice[][] }

export interface MatchupCard extends Meta {
  type: 'matchup'
  role: Role
  you: Icon & Rate
  enemy: Icon
  /** Your win rate in this exact matchup. Null when OP.GG has no sample. */
  headToHead: Rate | null
  /** OP.GG's own lane tip. Often badly worded, so only the AI reads it. */
  tip: string | null
  builds: ItemSet[]
}
export interface ChampionsCard extends Meta {
  type: 'champions'
  role: Role
  rows: TierRow[]
}
export interface BuildCard extends Meta {
  type: 'build'
  role: Role
  champion: Icon
  against: Icon | null
  runes: { primary: string; secondary: string; names: string[]; winRate: number; games: number; page?: RunePage | null; /** What an import needs. Missing on cards saved by older versions. */ ids?: RuneIds | null } | null
  skillOrder: string[]
  /** The ability to level at each level. */
  skillPath?: (Rate & { order: string[] }) | null
  spells?: (Rate & { icons: Icon[] }) | null
  starter: ItemSet | null
  boots: ItemSet | null
  core: ItemSet[]
  later: { slot: string; options: ItemSet[] }[]
}
export interface ItemsCard extends Meta {
  type: 'items'
  items: (Icon & { gold: number; stats: string[]; effects: string })[]
}
export interface TierListCard extends Meta {
  type: 'tierlist'
  role: Role
  rows: TierRow[]
}
export interface OptionsCard {
  type: 'options'
  title: string
  options: { name: string; when: string; upside: string; downside: string }[]
}
/** What killing a player pays. A range, because bounties can be held back. */
export interface Worth { low: number; high: number; base: number; bounty: number; leaning: 'high' | 'low' | 'unclear' | 'exact-ish' }
export interface Objective { name: string; at: number; up: boolean; until?: number }
export interface PlayerState { champion: string; role: Role | null; level: number; kills: number; deaths: number; assists: number; cs: number; items: string[]; itemGold: number; respawnIn: number; spells?: string[]; runes?: string; vision?: number }
export interface TeamState { players: PlayerState[]; itemGold: number; kills: number; dragons: string[]; barons: number; turrets: number; /** When each of this team's fallen inhibitors comes back. */ inhibitorsBack?: number[]; steals?: number; aces?: number; firstBlood?: boolean }
/** Only League's own player gets this much detail. Nothing like it exists for anyone else. */
export interface YourDetail { stats: string[]; abilities: string | null; runes: string[] }
export interface GameState {
  mode: string
  /** False in modes whose rules differ, where timers and bounties aren't calculated. */
  standard: boolean
  time: number; unspent: number; you: PlayerState; detail?: YourDetail; yours: TeamState; enemy: TeamState; objectives: Objective[]; worth: Worth | null
  /** Only in Arena. `yours` then has the teammates known so far, and `enemy` has everyone else. */
  arena?: { teamSize: number | null; /** Other teams, as far as they're known. */ teams: PlayerState[][]; unplaced: PlayerState[] }
}
export interface GameCard { type: 'game'; time: number; yours: TeamState; enemy: TeamState }
export interface WorthCard { type: 'worth'; time: number; champion: string; worth: Worth; itemGold: number; unspent: number; rulesPatch: string }
/** One champion you could pick, with the reasons in order of weight. */
export interface PickChoice extends Icon, Rate {
  tier: number
  /** Short sentences, each built from a real number. */
  reasons: string[]
  /** This champion's win rate into your lane opponent. */
  versus?: Rate
  /** Your own saved results on it. */
  yours?: { games: number; wins: number; mastery?: number }
}
/** What to pick in champ select: from what you play, and from everyone's results. */
export interface PicksCard extends Meta {
  type: 'picks'
  role: Role
  opponent: string | null
  /** Champions you've played. Empty until the app has seen your games. */
  suggested: PickChoice[]
  optimal: PickChoice[]
}
export type Card = MatchupCard | ChampionsCard | BuildCard | ItemsCard | TierListCard | OptionsCard | GameCard | WorthCard | PicksCard

/** One place in champ select. Enemy roles are hidden, so theirs are guesses. */
export interface Seat { role: Role | null; champion: Icon | null; you: boolean; /** How the champion does in that role. */ rate: (Rate & { tier: number }) | null }
export interface ChampSelect { role: Role | null; you: Icon | null; team: Seat[]; foes: Seat[]; allies: Icon[]; enemies: Icon[]; /** Banned by either team. Missing in states saved by older versions. */ bans?: Icon[]; opponent: string | null; guessed: boolean; /** Your pick is locked in, not just hovered. Missing in states saved by older versions. */ locked?: boolean; cards: Card[]; error?: string }
/** A champion on the Champions tab, with the roles they're really played in. */
export interface ChampionRow extends Icon { roles: Role[] }
/** A stretch of an ability's tooltip. `kind` says what it is about, as the game's own tooltip marks it. */
export interface AbilityPiece { text: string; kind?: 'physical' | 'magic' | 'true' | 'heal' | 'shield' | 'move' | 'speed' | 'vamp' | 'ad' | 'ap' | 'armor' | 'mr' | 'mana' | 'health' | 'status' | 'key' }
export interface Ability extends Icon {
  key: string; text: string; cooldown: string
  /** What it costs to cast at each rank, when it costs anything. */
  cost?: string
  /** The game's full tooltip with its real numbers, when every one of them could be read for certain. */
  detail?: AbilityPiece[]
}
/**
 * One lane opponent. `delta` is how much better the champion does into them than champions usually do.
 * `normal` also takes off how far above 50% the champion already is, so a strong champion doesn't look good into everyone.
 * Both are missing when the opponent has no tier list row in this role.
 */
export interface Matchup extends Icon, Rate { delta?: number; normal?: number }
export interface ChampionPage {
  champion: Icon
  role: Role
  roles: Role[]
  /** How this champion's games divide between roles, biggest first. */
  split: { role: Role; share: number; winRate: number }[]
  /** Win rate in this role at Emerald and above, which matchups and teammates are held against. */
  laneWinRate: number | null
  rank: RankGroup
  stats: (Rate & { pickRate: number; banRate: number; kda: number }) | null
  /** Place in the role's tier list, which is always Emerald and above. */
  place: { tier: number; rank: number; of: number; moved: number } | null
  build: BuildCard
  /** Everyone faced in this role, most played first. Emerald and above. */
  matchups: Matchup[]
  lengths: { from: number; to: number | null; winRate: number }[]
  /** Oldest patch first. */
  trends: { patch: string; win: number; pick: number; ban: number }[]
  abilities: Ability[]
}

/** One choice among several, with how often it's taken. */
export interface Picked extends Rate { pickRate: number }
export interface RuneSetup extends Picked { primary: string; secondary: string; names: string[]; keystone: Icon | null; page: RunePage | null; ids: RuneIds | null }
export interface RuneTree { name: string; icon: string; rows: (Icon & Partial<Picked>)[][] }
/** Every table of choices for a champion: spells, skills, items by slot and runes. */
export interface DeepStats extends Meta {
  champion: Icon
  role: Role
  /** The lanes the numbers were added up from. One name when it's a single matchup. */
  against: string[]
  single: boolean
  games: number
  spells: (Picked & { icons: Icon[] })[]
  /** Which abilities to max, first to last. */
  skills: (Picked & { order: string[] })[]
  starters: ItemSet[]
  boots: ItemSet[]
  /** By the order they're bought: first item, then second, and so on. */
  slots: ItemSet[][]
  /** Whole build orders: the first two items, then the first three. */
  paths: ItemSet[][]
  pages: RuneSetup[]
  /** Every rune by where it's taken. Null when Riot's rune list couldn't be loaded. */
  grid: { primary: RuneTree[]; secondary: RuneTree[]; shards: (Icon & Partial<Picked>)[][] } | null
}
/** One ranked game by a player near the top of a champion's ladder. */
export interface LadderGame {
  player: string; tier: string; lp: number; playedAt: number; won: boolean; role: Role | null
  kills: number; deaths: number; assists: number; keystone: Icon | null; spells: Icon[]; items: Icon[]
}

/** OP.GG's names for Riot's servers. */
export const REGIONS = ['NA', 'EUW', 'EUNE', 'KR', 'BR', 'LAN', 'LAS', 'OCE', 'JP', 'TR', 'RU', 'SG', 'TW', 'VN', 'ME'] as const
export type Region = (typeof REGIONS)[number]
export interface Rank { queue: string; tier: string; division: string; lp: number; wins: number; losses: number }
export interface GameRow {
  id: number; playedAt: number; queue: string; ranked: boolean; duration: number; patch: string; result: 'win' | 'loss' | 'remake'
  champion: Icon; level: number; kills: number; deaths: number; assists: number; cs: number; gold: number; damage: number
  /** Null for games from OP.GG, which doesn't share it. */
  vision: number | null
  /** Your share of the team's kills you had a part in, 0 to 1. */
  killShare: number; items: Icon[]
  /** Everyone's champions, your team first. */
  lineup: Icon[][]
}
export type PlayerRow = Pick<GameRow, 'champion' | 'level' | 'kills' | 'deaths' | 'assists' | 'cs' | 'gold' | 'damage' | 'vision' | 'items'> & { you: boolean }
export interface GameDetail { id: number; teams: { yours: boolean; won: boolean; kills: number; gold: number; dragons: number; barons: number; turrets: number; players: PlayerRow[] }[] }
/** One finished game minute by minute. Players are in the same order as the game's teams, yours first. */
export interface GameTimeline {
  minutes: number[]
  players: { gold: number[]; cs: number[]; level: number[]; takedowns: number[]; deaths: number[]; share: number[] }[]
  /** Who you were up against, worked out from where everyone stood early on. */
  rival: number
}
export interface PlayedChampion extends Icon { games: number; wins: number; kills: number; deaths: number; assists: number; csPerMinute: number }
export interface Profile {
  name: string; tag: string; icon: string; level: number; ranks: Rank[]
  /** Where the account plays. Null until it's linked or the League client says. */
  region: Region | null
  /** Set when the account was linked by Riot ID, so OP.GG fills in games too. */
  link: { checkedAt: number | null; checking: boolean; error?: string } | null
  mastery: (Icon & { level: number; points: number })[]
  /** Newest first. Only games the app has seen, because the client keeps a short history. */
  games: GameRow[]
  champions: PlayedChampion[]
}

/** An Arena augment and what it does. `Event` ones come from special rounds. */
export interface Augment extends Icon { rarity: 'Silver' | 'Gold' | 'Prismatic' | 'Event'; text: string }
/** Whether Arena can be queued right now, and what Riot calls the versions that are on. */
export interface Arena { open: boolean; names: string[] }

/** What can fill the window. An open chat isn't a tab of its own: it opens from Home or the sidebar. */
export const TABS = ['home', 'live', 'champions', 'tiers', 'matches', 'chat'] as const
export type Tab = (typeof TABS)[number]
/** What's on screen. Sent with a question so "this champion" or "that game" makes sense. */
export interface View { tab: Tab; champion?: string; role?: Role; /** The tier list for every role at once. */ all?: boolean; game?: number }

export interface RulesUpdate { patch: string; url: string; skipped: number; changes: { before: string; after: string; reason: string; quote: string }[] }
export interface RulesStatus { rules: string; live: string | null; outdated: boolean }
export interface Hotkey { keys: string; label: string }
/** The overlay's four ready-made questions. Arena has no bounties or objectives, so it has its own. */
export const LIVE_QUESTIONS = {
  rift: [['Worth', 'What am I worth right now?'], ['Buy', 'What should I buy next?'], ['Fight', 'Can we fight right now?'], ['Plan', "What's our plan for the next minute?"]],
  arena: [['Augments', 'What kind of augments should I look for?'], ['Buy', 'What should I buy next?'], ['Threats', 'Who should we worry about, and how do we beat them?'], ['Fight', 'How should our team play the next fight?']],
} as const
/** What the overlay's own buttons do. Grab and drop move it. */
export const OVERLAY_ACTIONS = ['type', 'done', 'mini', 'hide', 'grab', 'drop'] as const
export type OverlayAction = (typeof OVERLAY_ACTIONS)[number]
/** Sent when the voice key is pressed during a game. */
export const VOICE_KEY = 'Ctrl+Shift+V'
export interface OverlayState { typing: boolean; /** Shrunk to a small bar. */ mini: boolean; conversationId: string; hotkeys: Hotkey[] }

/** `data` holds facts the app looked up, which the answer's own layout points at by name. It isn't drawn by itself. */
export type Part = { kind: 'text'; text: string } | { kind: 'card'; card: Card } | { kind: 'data'; name: string; data: Record<string, unknown> }
export interface Message { role: 'user' | 'assistant'; parts: Part[]; error?: string }
export interface Conversation { id: string; title: string; updatedAt: number }

export type ChatEvent = { conversationId: string } & (
  | { type: 'start'; question: string }
  | { type: 'text'; itemId: string; delta: string }
  | { type: 'card'; card: Card }
  | { type: 'data'; name: string; data: Record<string, unknown> }
  | { type: 'status'; text: string }
  | { type: 'done'; error?: string }
)

/** A model your Codex login offers. `fast` means it can run at twice the speed for more of your limit. */
export interface Model { id: string; name: string; efforts: string[]; fast: boolean }
export interface Choice { model: string; effort: string; fast: boolean }
export interface Picker { models: Model[]; choice: Choice; standard: Choice }
export interface AiStatus { state: 'starting' | 'signed-out' | 'ready' | 'error'; detail?: string; picker?: Picker }

/** Pictures by name in lower case, for answers that mention a champion or item. */
export interface Pictures {
  champions: Record<string, Icon>; items: Record<string, Icon>
  /** By champion: the passive, then Q, W, E and R. */
  abilities?: Record<string, Icon[]>
  runes?: Record<string, Icon>
  /** Summoner spells, such as Flash. */
  spells?: Record<string, Icon>
}

export interface CompanionApi {
  pictures(): Promise<Pictures>
  /** A detailed picture of Summoner's Rift made from the player's own game files, or null. The first time takes a few seconds. */
  riftMap(): Promise<string | null>
  aiStatus(): Promise<AiStatus>
  /** Used for every question from now on, in the overlay too. Null goes back to the default. */
  chooseModel(choice: Choice | null): Promise<void>
  reconnect(): Promise<void>
  /** `spoken` marks a question that came from the microphone, so misheard names are read kindly. */
  ask(conversationId: string, text: string, view?: View, spoken?: boolean): Promise<void>
  /** Loads the voice model while you're still talking. */
  voiceWarm(): Promise<void>
  /** Turns one recording into text on this PC: 16,000 samples a second, one channel. Empty when nothing was said. */
  transcribe(pcm: Float32Array): Promise<string>
  stop(): Promise<void>
  conversations(): Promise<Conversation[]>
  messages(id: string): Promise<Message[]>
  remove(id: string): Promise<void>
  profile(): Promise<Profile | null>
  /** Tracks this public Riot ID. No login. */
  linkAccount(riotId: string, region: Region): Promise<void>
  unlinkAccount(): Promise<void>
  refreshAccount(): Promise<void>
  gameDetail(id: number): Promise<GameDetail | null>
  /** Null when it was never saved and the League client is closed. */
  gameTimeline(id: number): Promise<GameTimeline | null>
  champions(): Promise<ChampionRow[]>
  championPage(champion: string, role?: Role, rank?: RankGroup): Promise<ChampionPage>
  /** The champions this one struggles against most, with its win rate into them. */
  counterPicks(champion: string, role: Role): Promise<(Icon & Rate)[]>
  /** Teammates in another role, most played together first. */
  teammates(champion: string, role: Role, other: Role): Promise<(Icon & Rate)[]>
  versus(champion: string, opponent: string, role: Role): Promise<Card[]>
  /** Without an opponent, the champion's most common lanes are added together. */
  deepStats(champion: string, role: Role, opponent?: string): Promise<DeepStats>
  /** Recent ranked games on this champion by the players who play it most. */
  ladderGames(champion: string, region: Region): Promise<LadderGame[]>
  tierList(role: Role): Promise<TierListCard>
  game(): Promise<GameState | null>
  champSelect(): Promise<ChampSelect | null>
  /** Null while the League client is closed. */
  arena(): Promise<Arena | null>
  augments(): Promise<Augment[]>
  /** The augments you've told the app you have this game. League doesn't share them. */
  myAugments(): Promise<string[]>
  setMyAugments(names: string[]): Promise<void>
  chooseOpponent(champion: string): Promise<void>
  rulesStatus(): Promise<RulesStatus>
  proposeRules(): Promise<RulesUpdate>
  approveRules(): Promise<void>
  /** Both change League, so they only ever run from a button. */
  importRunes(runes: RunesToImport): Promise<void>
  importItems(items: ItemsToImport): Promise<void>
  overlayState(): Promise<OverlayState>
  overlayAct(action: OverlayAction): Promise<void>
  /** One of the four ready-made questions, counted from 0. */
  overlayAsk(question: number): Promise<void>
  /** Where the overlay's buttons are. Clicks anywhere else reach the game. */
  overlayButtons(at: { x: number; y: number; width: number; height: number }[]): Promise<void>
  /** Whether the overlay opens in games at all. */
  overlayOn(): Promise<boolean>
  setOverlayOn(on: boolean): Promise<void>
  /** Matches the window to the theme. True when Windows tints the sidebar with your wallpaper. */
  windowTheme(theme: 'system' | 'light' | 'dark'): Promise<boolean>
  onProfile(cb: (p: Profile | null) => void): () => void
  onGame(cb: (g: GameState | null) => void): () => void
  onChampSelect(cb: (c: ChampSelect | null) => void): () => void
  onArena(cb: (a: Arena | null) => void): () => void
  onOverlay(cb: (o: OverlayState) => void): () => void
  /** The voice key was pressed. Only the overlay hears this. */
  onVoiceKey(cb: () => void): () => void
  /** How much of the voice model has been downloaded, from 0 to 1. Only happens the first time. */
  onVoiceLoading(cb: (share: number) => void): () => void
  onChat(cb: (e: ChatEvent) => void): () => void
  onAiStatus(cb: (s: AiStatus) => void): () => void
}
