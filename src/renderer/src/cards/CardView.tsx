import { type ReactNode, useState } from 'react'
import { itemsOf, runesOf } from '../../../shared/import'
import type { RankGroup } from '../../../shared/types'
import type { BuildCard, Card, ChampionsCard, GameCard, Icon, ItemsCard, ItemSet, MatchupCard, OptionsCard, PickChoice, PicksCard, Rate, Role, RunePage, TeamState, TierListCard, WorthCard } from '../../../shared/types'
import { Icon as Glyph } from '../icons'
import { Rich } from '../Rich'
import { abilityOf, usePictures } from '../pictures'

export const pct = (n: number, digits = 2) => `${(n * 100).toFixed(digits)}%`
/** Pick and ban rates come rounded to whole percents. */
export const share = (n: number) => (n < 0.005 ? '<1%' : pct(n, 0))
export const TierMark = ({ tier }: { tier: number }) => <span className={`tier-mark t${tier}`}>{tier === 0 ? 'OP' : tier}</span>
export const count = (n: number) => n.toLocaleString('en-US')
export const ROLE: Record<Role, string> = { top: 'Top', jungle: 'Jungle', mid: 'Mid', adc: 'Bot', support: 'Support' }
export const SMALL_SAMPLE = 500
const ART = 'https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default'
const FILE: Record<Role, string> = { top: 'top', jungle: 'jungle', mid: 'middle', adc: 'bottom', support: 'utility' }
/** The game's own role icon. The role is always written nearby or in the tooltip. */
export const RoleIcon = ({ role, size = 16 }: { role: Role; size?: number }) => <img className="art" src={`${ART}/svg/position-${FILE[role]}.svg`} alt="" title={ROLE[role]} width={size} height={size} />
export const Crest = ({ tier, size = 24 }: { tier: string; size?: number }) => <img className="art" src={`${ART}/images/ranked-mini-crests/${tier.toLowerCase() || 'unranked'}.svg`} alt="" width={size} height={size} />
export const RANK_LABEL: Record<RankGroup, string> = {
  emerald_plus: 'Emerald +', all: 'All ranks', challenger: 'Challenger', grandmaster: 'Grandmaster', master_plus: 'Master +', master: 'Master', diamond_plus: 'Diamond +', diamond: 'Diamond',
  emerald: 'Emerald', platinum_plus: 'Platinum +', platinum: 'Platinum', gold_plus: 'Gold +', gold: 'Gold', silver: 'Silver', bronze: 'Bronze', iron: 'Iron',
}
/** A group of ranks by name, with the crest of its lowest rank. "All ranks" has no crest of its own. */
export const Rank = ({ group, size = 16 }: { group: RankGroup; size?: number }) => <span className="role-tag rank-tag">{group !== 'all' && <Crest tier={group.replace('_plus', '')} size={size} />}{RANK_LABEL[group]}</span>
export const Kda = ({ of: p }: { of: { kills: number; deaths: number; assists: number } }) => <span className="kda-text"><span className="good">{p.kills}</span> / <span className="bad">{p.deaths}</span> / <span className="helped">{p.assists}</span></span>
/** Green from 50% up, red below. */
export const tone = (winRate: number) => (winRate >= 0.5 ? 'good' : 'bad')
const RoleTag = ({ role }: { role: Role }) => <span className="role-tag"><RoleIcon role={role} />{ROLE[role]}</span>

export const Img = ({ of, size = 32 }: { of: Icon; size?: number }) => <img src={of.icon} alt={of.name} title={of.name} width={size} height={size} />
export const Games = ({ games }: { games: number }) => (
  <span className="muted">{count(games)} games{games < SMALL_SAMPLE && <> · <em className="small-sample">small sample</em></>}</span>
)

/** Bar that grows left or right from an even 50%. The scale covers 40% to 60%. */
export function WinBar({ rate, label }: { rate: { winRate: number; games?: number }; label: string }) {
  const over = rate.games === undefined ? '' : ` over ${count(rate.games)} games`
  const off = Math.max(-1, Math.min(1, (rate.winRate - 0.5) / 0.1))
  return (
    <div className="winbar" role="img" aria-label={`${label}: ${pct(rate.winRate)} win rate${over}`} title={`${label}: ${pct(rate.winRate, 2)}${over}. Middle line is 50%, edges are 40% and 60%.`}>
      <span className={off < 0 ? 'fill below' : 'fill above'} style={{ width: `${Math.abs(off) * 50}%`, [off < 0 ? 'right' : 'left']: '50%' }} />
    </div>
  )
}

/** Where the numbers come from, and any catch in reading them, shows when you point at the title. */
const Frame = ({ title, side, meta, tip = meta && `Patch ${meta.patch} · ${meta.source}`, children }: { title: ReactNode; side?: ReactNode; meta?: { patch: string; source: string }; tip?: string; children: ReactNode }) => (
  <section className="card">
    <header><h3 title={tip}>{title}</h3>{side && <span className="side">{side}</span>}</header>
    {children}
  </section>
)

const Set = ({ set, label }: { set: ItemSet; label?: string }) => (
  <div className="set">
    {label !== undefined && <span className="set-label">{label}</span>}
    <span className="icons">{set.items.map((i, n) => <Img key={n} of={i} />)}</span>
    <span className="set-stats"><b className={tone(set.winRate)}>{pct(set.winRate)}</b> <Games games={set.games} /></span>
  </div>
)

function Matchup({ c }: { c: MatchupCard }) {
  const h = c.headToHead
  return (
    <Frame title={`${c.you.name} vs ${c.enemy.name}`} side={<RoleTag role={c.role} />} meta={c}>
      <div className="versus">
        <Img of={c.you} size={72} />
        <div className="versus-mid">
          {h ? <><strong className={`hero ${tone(h.winRate)}`}>{pct(h.winRate)}</strong><span className="muted">{c.you.name} win rate</span><WinBar rate={h} label={`${c.you.name} into ${c.enemy.name}`} /><Games games={h.games} /></>
            : <span className="muted">OP.GG has no games for this matchup.</span>}
        </div>
        <Img of={c.enemy} size={72} />
      </div>
      {c.you.games > 0 && <p className="muted">{c.you.name} overall in this role: {pct(c.you.winRate)}</p>}
      {c.builds.length > 0 && <><h4>Core items</h4>{c.builds.map((b, i) => <Set key={i} set={b} />)}</>}
    </Frame>
  )
}

function Table({ c, title }: { c: ChampionsCard | TierListCard; title: string }) {
  return (
    <Frame title={title} side={<RoleTag role={c.role} />} meta={c}>
      <table>
        <thead><tr><th>Champion</th><th className="wide">Win rate</th><th>Pick</th><th>Ban</th><th>Tier</th></tr></thead>
        <tbody>
          {c.rows.map((r) => (
            <tr key={r.name}>
              <td><span className="champ"><Img of={r} size={28} />{r.name}</span></td>
              <td><span className="rate"><b className={tone(r.winRate)}>{pct(r.winRate)}</b><WinBar rate={r} label={r.name} /></span></td>
              <td>{share(r.pickRate)}</td><td>{share(r.banRate)}</td><td><TierMark tier={r.tier} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Frame>
  )
}

/** Both rune trees as they look in the client: what to take is lit, the rest is dimmed. */
export const Runes = ({ page }: { page: RunePage }) => (
  <div className="rune-page">
    {page.trees.map((t, n) => (
      <div key={t.name}><b className="champ"><img src={t.icon} alt="" width={22} height={22} />{t.name}</b>
        {t.rows.map((row, i) => <div key={i} className={n === 0 && i === 0 ? 'rune-row keystones' : 'rune-row'}>{row.map((r) => <img key={r.name} src={r.icon} className={r.on ? 'on' : ''} alt={r.on ? r.name : ''} title={r.name} width={32} height={32} />)}</div>)}
        {n === 1 && page.shards.length > 0 && <div className="shards">{page.shards.map((row, i) => <div key={i} className="rune-row">{row.map((r, k) => <img key={k} src={r.icon} className={r.on ? 'on' : ''} alt={r.on ? r.name : ''} title={r.name} width={22} height={22} />)}</div>)}</div>}
      </div>
    ))}
  </div>
)

/** Which ability to level at each level. */
function SkillPath({ order, of }: { order: string[]; of: string }) {
  const pics = usePictures(true)
  return <div className="skill-path" role="img" aria-label={`Level order: ${order.join(', ')}`}>
    {['Q', 'W', 'E', 'R'].map((k) => {
      const icon = abilityOf(pics, `${of} ${k}`)
      return <div key={k}><b>{icon && <img src={icon.icon} alt="" width={24} height={24} loading="lazy" />}<i>{k}</i></b>{order.map((o, i) => <span key={i} className={o === k ? 'on' : ''}>{o === k && i + 1}</span>)}</div>
    })}
  </div>
}

/** Puts this build into League. Hidden in the overlay, since runes are locked once a game starts. */
function Imports({ c }: { c: BuildCard }) {
  const runes = runesOf(c, ROLE[c.role]), items = itemsOf(c, ROLE[c.role])
  const [done, setDone] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const run = async (what: 'runes' | 'items', go: () => Promise<void>) => {
    setError('')
    setDone((d) => ({ ...d, [what]: 'Importing…' }))
    try { await go(); setDone((d) => ({ ...d, [what]: 'Imported' })) } catch (e) { setDone((d) => ({ ...d, [what]: '' })); setError((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')) }
  }
  return (
    <div className="imports">
      {runes && <button disabled={done.runes === 'Importing…'} onClick={() => void run('runes', () => window.companion.importRunes(runes))} title="Adds a rune page in the League client and selects it"><Glyph name={done.runes === 'Imported' ? 'check' : 'import'} />{done.runes || 'Import runes'}</button>}
      {items && <button disabled={done.items === 'Importing…'} onClick={() => void run('items', () => window.companion.importItems(items))} title={`Adds an item set for ${c.champion.name} to the in-game shop`}><Glyph name={done.items === 'Imported' ? 'check' : 'import'} />{done.items || 'Import items'}</button>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}

const Build = ({ c }: { c: BuildCard }) => (
  <Frame title={<span className="champ"><Img of={c.champion} size={36} />{c.champion.name}{c.against && ` into ${c.against.name}`}</span>} side={<RoleTag role={c.role} />} meta={c}>
    <Imports c={c} />
    {c.runes && <div className="runes">{c.runes.page ? <Runes page={c.runes.page} /> : <p><b>{c.runes.names[0]}</b> · {c.runes.names.slice(1).join(' · ')}</p>}<p className="muted"><span className={tone(c.runes.winRate)}>{pct(c.runes.winRate)}</span> · <Games games={c.runes.games} /></p></div>}
    {c.skillOrder.length > 0 && <div className="skills"><p><b>Max</b> {c.skillOrder.join(' → ')}</p>{c.skillPath && <SkillPath order={c.skillPath.order} of={c.champion.name} />}</div>}
    {c.spells && c.spells.icons.length > 0 && <Set set={{ ...c.spells, items: c.spells.icons, pickRate: 0 }} label="Spells" />}
    {c.starter && <Set set={c.starter} label="Start" />}
    {c.boots && <Set set={c.boots} label="Boots" />}
    {c.core.map((s, i) => <Set key={i} set={s} label={i ? '' : 'Core'} />)}
    {c.later.map((l) => (
      <div className="set" key={l.slot}><span className="set-label" title="Later items look stronger because only games that last, often won ones, reach them.">{l.slot}</span>
        <span className="later">{l.options.map((o, i) => <span key={i} title={`${count(o.games)} games`}>{o.items.map((x, n) => <Img key={n} of={x} size={28} />)} {o.games < SMALL_SAMPLE ? <em className="muted">{count(o.games)} games</em> : <span className={tone(o.winRate)}>{pct(o.winRate, 0)}</span>}</span>)}</span>
      </div>
    ))}
  </Frame>
)

const Items = ({ c }: { c: ItemsCard }) => (
  <Frame title={c.items.length > 1 ? 'Item comparison' : c.items[0]?.name} meta={c}>
    <div className="items">
      {c.items.map((i) => (
        <article key={i.name}><span className="champ"><Img of={i} size={40} /><span><b>{i.name}</b><br /><span className="muted">{count(i.gold)} gold</span></span></span>
          <ul>{i.stats.map((s) => <li key={s}><Rich text={s} /></li>)}</ul>{i.effects && <p className="muted"><Rich text={i.effects} /></p>}</article>
      ))}
    </div>
  </Frame>
)

const Options = ({ c }: { c: OptionsCard }) => (
  <Frame title={c.title}>
    <div className="items">
      {c.options.map((o) => (
        <article key={o.name}><b>{o.name}</b><p><Rich text={o.when} /></p><p><span className="tag">+ Upside</span> <Rich text={o.upside} /></p><p><span className="tag">− Downside</span> <Rich text={o.downside} /></p></article>
      ))}
    </div>
  </Frame>
)

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const LEANING: Record<WorthCard['worth']['leaning'], string> = {
  high: 'Your team is ahead, so probably near the top of the range.', low: "Your team isn't ahead, so your bounty is probably held back.",
  unclear: 'The teams are close, so it could be either end.', 'exact-ish': 'You have no paid bounty right now.',
}

const WorthView = ({ c }: { c: WorthCard }) => (
  <Frame title="What you’re worth" side={`at ${clock(c.time)}`} tip={`Estimate from kills, deaths and farm, rules patch ${c.rulesPatch}. The scoreboard (Tab) shows the real bounty.`}>
    <div><strong className="hero">{c.worth.low === c.worth.high ? `about ${count(c.worth.low)}` : `${count(c.worth.low)} to ${count(c.worth.high)}`}</strong> <span className="muted">gold for killing you</span></div>
    <p>{LEANING[c.worth.leaning]}</p>
    <table className="sums"><tbody>
      <tr><td>Kill value at your level and deaths</td><td>{count(c.worth.base)}</td></tr>
      <tr><td>Bounty, if it’s active</td><td>{count(c.worth.bounty)}</td></tr>
      <tr><td>Your items</td><td>{count(c.itemGold)}</td></tr>
      <tr><td>Your unspent gold</td><td>{count(c.unspent)}</td></tr>
    </tbody></table>
  </Frame>
)

/** Item gold for both teams on one bar, split at each team's share. */
export function GoldBar({ yours, enemy }: { yours: number; enemy: number }) {
  const share = yours + enemy ? yours / (yours + enemy) : 0.5
  const diff = yours - enemy
  return (
    <div className="gold">
      <p><b>{diff === 0 ? 'Even' : `${diff > 0 ? '+' : '−'}${count(Math.abs(diff))}`}</b><span className="muted">item gold</span></p>
      <div className="goldbar" title={`Your team ${count(yours)}, enemy ${count(enemy)} item gold`} role="img" aria-label={`Item gold: your team ${count(yours)}, enemy ${count(enemy)}`}>
        <span className="mine" style={{ flex: share }} /><span className="theirs" style={{ flex: 1 - share }} />
      </div>
    </div>
  )
}

function Game({ c }: { c: GameCard }) {
  const row = (label: string, value: (t: TeamState) => string | number) => <tr><td>{value(c.yours)}</td><th>{label}</th><td>{value(c.enemy)}</td></tr>
  const level = (t: TeamState) => (t.players.reduce((a, p) => a + p.level, 0) / Math.max(1, t.players.length)).toFixed(1)
  return (
    <Frame title="Teams right now" side={`at ${clock(c.time)}`} tip="Item gold is the value of visible items. Unspent enemy gold isn’t known.">
      <GoldBar yours={c.yours.itemGold} enemy={c.enemy.itemGold} />
      <table className="teams">
        <thead><tr><td><i className="key mine" />Your team</td><th /><td><i className="key theirs" />Enemy</td></tr></thead>
        <tbody>
          {row('Item gold', (t) => count(t.itemGold))}{row('Average level', level)}{row('Kills', (t) => t.kills)}{row('Turrets', (t) => t.turrets)}
          {row('Dragons', (t) => t.dragons.length)}{row('Barons', (t) => t.barons)}
          {row('Dead now', (t) => t.players.filter((p) => p.respawnIn).map((p) => `${p.champion} ${p.respawnIn}s`).join(', ') || 'none')}
        </tbody>
      </table>
    </Frame>
  )
}

const Choice = ({ p, against }: { p: PickChoice; against: string | null }) => (
  <li>
    <Img of={p} size={44} />
    <div>
      <span className="pick-head"><b>{p.name}</b><TierMark tier={p.tier} />
        <span className={`pick-rate ${tone((p.versus ?? p).winRate)}`} title={p.versus && against ? `${p.name}'s win rate into ${against}` : `${p.name}'s win rate in this role`}>{pct((p.versus ?? p).winRate)}</span>
        {p.versus && against && <span className="muted">into {against}</span>}</span>
      <ul>{p.reasons.map((r) => <li key={r}><Rich text={r} /></li>)}</ul>
    </div>
  </li>
)
/** Two short lists: what you play, and what the numbers like most. They can agree. */
const Picks = ({ c }: { c: PicksCard }) => (
  <Frame title="What to pick" side={ROLE[c.role]} meta={c}>
    <div className="picks">
      <section><h4>Suggested <span className="muted">from champions you play</span></h4>
        {c.suggested.length ? <ul className="pick-list">{c.suggested.map((p) => <Choice key={p.name} p={p} against={c.opponent} />)}</ul> : <p className="muted">None of your champions are open in this role yet. Alune learns them from the games you play.</p>}</section>
      <section><h4>Best fit <span className="muted">for this draft, by win rates</span></h4>
        <ul className="pick-list">{c.optimal.map((p) => <Choice key={p.name} p={p} against={c.opponent} />)}</ul></section>
    </div>
    <p className="muted a-note">Built from win rates in the role, into your lane opponent and beside your teammates. Ask Alune how a pick’s abilities fit the two teams.</p>
  </Frame>
)

export function CardView({ card: c }: { card: Card }) {
  switch (c.type) {
    case 'matchup': return <Matchup c={c} />
    case 'champions': return <Table c={c} title="Champion comparison" />
    case 'tierlist': return <Table c={c} title="Best champions right now" />
    case 'build': return <Build c={c} />
    case 'items': return <Items c={c} />
    case 'game': return <Game c={c} />
    case 'worth': return <WorthView c={c} />
    case 'options': return <Options c={c} />
    case 'picks': return <Picks c={c} />
  }
}
