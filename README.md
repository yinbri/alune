<div align="center">
  <img src="src/renderer/public/minion.png" width="88" alt="Alune's pixel minion">
  <h1>Alune</h1>
  <p><strong>Use your own ChatGPT subscription on the Rift.</strong></p>
  <p>Ask about your lane, check your next buy, and review your last game.<br>Alune uses your existing Codex access. No separate Alune subscription or API key required.</p>
  <p>
    <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/License-MIT-92E6C4?style=flat-square"></a>
    <img alt="Windows" src="https://img.shields.io/badge/Windows-Desktop-83C5FF?style=flat-square">
    <img alt="AI powered by Codex" src="https://img.shields.io/badge/AI-Codex-C4ACFF?style=flat-square">
    <img alt="Electron" src="https://img.shields.io/badge/Electron-252634?style=flat-square&amp;logo=electron&amp;logoColor=9FE6F4">
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-252634?style=flat-square&amp;logo=typescript&amp;logoColor=83C5FF">
  </p>
  <p><a href="#screenshots">Screenshots</a> · <a href="#quick-start">Quick start</a> · <a href="#overlay-shortcuts">Overlay shortcuts</a> · <a href="#development">Development</a></p>
</div>

![Alune Home in dark mode with a fictional player profile, recent games and strongest picks](docs/screenshots/home-dark.png)

## From draft to post-game

| | Ask Alune | What you can check |
|:--|:--|:--|
| ⚔️ **Champ select** | How do I play Ahri into Zed? | Compare the lane win rate with Ahri’s average, check sample sizes and import a build. |
| 🛒 **In game** | Can I afford to recall before Baron? | Check your unspent gold, both teams’ items and the objective timer in the overlay. |
| 📈 **After a game** | Am I farming better on Ahri lately? | Review recent matches, compare CS per minute and see which champions you win with most. |

## Screenshots

![Alune showing Ahri’s runes, lane matchups and an answer about playing against Zed](docs/screenshots/champion-asked.png)

Select a screenshot to open it at full size. These captures use sample player data and scripted chat responses.

| [![Champ select showing Ahri against Zed](docs/screenshots/draft.png)](docs/screenshots/draft.png) | [![Live game showing objective timers and both teams](docs/screenshots/live.png)](docs/screenshots/live.png) |
|:---:|:---:|
| **Champ select** · Lane opponent and build paths | **Live game** · Team stats and objectives |
| [![Mid lane tier list with win and ban rates](docs/screenshots/tier-list-dark.png)](docs/screenshots/tier-list-dark.png) | [![Home screen with recent games and strongest picks](docs/screenshots/home.png)](docs/screenshots/home.png) |
| **Tier list** · Filter by role and compare picks | **Home** · Recent form and strongest picks |

## Quick start

Use Windows with [Git](https://git-scm.com/), [Node.js](https://nodejs.org/) 22.12+ and npm. Run these commands in PowerShell.

```powershell
git clone https://github.com/yinbri/alune.git
cd alune
npm ci
```

> [!IMPORTANT]
> **Use your own ChatGPT subscription.** Choose **Sign in with ChatGPT** when you run `codex login`. Alune uses the account signed in to the Codex CLI, so [your plan’s Codex usage limits](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan) apply.

Skip these two commands if the Codex CLI is already signed in with the ChatGPT account you want to use.

```powershell
npm install -g @openai/codex
codex login
```

Open the League client, then start Alune from the repository folder.

```powershell
npm run dev
```

> [!TIP]
> Alune looks for League in `C:\Riot Games\League of Legends`. If you installed it elsewhere, set `$env:LEAGUE_DIR = 'D:\Games\League of Legends'` to your folder before starting Alune.

## Overlay shortcuts

Set League to **Borderless** and turn on **In-game overlay** in the sidebar. During a match, hold <kbd>Ctrl</kbd> + <kbd>Shift</kbd> and press a key below.

| Key | Action | Key | Action |
|:---:|:---|:---:|:---|
| <kbd>1</kbd> | Check your gold value | <kbd>2</kbd> | Ask what to buy next |
| <kbd>3</kbd> | Assess a fight | <kbd>4</kbd> | Plan the next minute |
| <kbd>Space</kbd> | Type a question | <kbd>H</kbd> | Hide or show the overlay |
| <kbd>V</kbd> | Ask by voice: press to talk, press again to send | | |

In **Arena**, keys 1 to 4 ask about augments, items, threats and the next fight. League doesn't share which augments you're offered, so type their names or add them on the Live game page.

## Data and controls

- **Game data** comes from the local League client and Live Client Data API. Alune also uses Riot Data Dragon for game assets and OP.GG for statistics and linked profiles. Arena augment descriptions come from CommunityDragon. A champion’s one-trick builds are recent ranked games by the players OP.GG’s public leaderboard lists for that champion.
- **Voice** is turned into text on your PC, so no sound leaves it. The first time you use it, Alune downloads a 76 MB speech model (Whisper, English only) to `~/.league-companion/voice`. Outside a game, use the microphone button in the chat box, or <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>V</kbd> while Alune is in front.
- **Chat** uses your Codex account. Questions and relevant game context can be sent to Codex. Alune stores conversation history and cached data locally in `~/.league-companion`.
- **Imports** run only when you click an import button. Rune imports replace previous `Companion: ` pages and select the new page. Item imports update `LeagueCompanion.json` for that champion.

## Development

The [Electron main process](src/main) handles League, Codex and SQLite. The [React interface](src/renderer/src) communicates with it through the [preload bridge](src/preload). Patch-specific rules live in [knowledge](knowledge).

| Command | Purpose |
|---|---|
| `npm run typecheck` | Check TypeScript |
| `npm test` | Run the default test suite |
| `npm run build` | Compile the desktop app into `out/` |
| `npm start` | Launch the compiled app |
| `npm run shortcut` | Put a shortcut on the desktop. Run it again if you move this folder |

Found a bug? [Open an issue](https://github.com/yinbri/alune/issues/new) with the steps to reproduce it and the League patch. Remove account details from screenshots and logs.

## License

Alune's original code is available under the [MIT License](LICENSE). Third-party artwork, game assets and data remain subject to their respective owners’ terms.

Alune is an independent fan project. It is not endorsed by Riot Games. League of Legends is a trademark of Riot Games, Inc.
