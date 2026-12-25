import { type ReactNode, useState } from 'react'
import { type Data, fill, readAttrs } from '../../shared/answer'
import { Mention, type MentionKind } from './Answer'
import { Rich } from './Rich'

/** Each word in its own span, so a new one can fade in without redrawing the ones before it. */
const words = (text: string): ReactNode => text.split(/(?<=\s)(?=\S)/).map((w, i) => <span key={i} className="word">{w}</span>)

/** Bold text and https links. Everything else stays plain. */
function inline(text: string, plain: (s: string) => ReactNode): ReactNode[] {
  return text.split(/(<(?:champ|item|ability|rune|spell)\s[^<>]*>(?:<\/(?:champ|item|ability|rune|spell)>)?|\*\*[^*]+\*\*|\[[^\]]+\]\(https:\/\/[^\s)]+\)|https:\/\/[^\s)<>]+)/g).map((s, i) => {
    const pic = /^<(champ|item|ability|rune|spell)\s([^<>]*)>/i.exec(s)
    if (pic) { const a = readAttrs(pic[2]!).name; return a && 'text' in a && <Mention key={i} kind={pic[1]!.toLowerCase() as MentionKind} name={a.text} /> }
    const link = /^\[([^\]]+)\]\((https:.+)\)$/.exec(s)
    if (link) return <a key={i} href={link[2]} target="_blank" rel="noreferrer">{plain(link[1]!)}</a>
    if (s.startsWith('https://')) return <a key={i} href={s} target="_blank" rel="noreferrer">{URL.canParse(s) ? new URL(s).hostname : s}</a>
    if (/^\*\*.+\*\*$/.test(s)) return <strong key={i}>{inline(s.slice(2, -2), plain)}</strong>
    return s && <span key={i}>{plain(s)}</span>
  })
}

/** Tidies the line still being written, so half-finished bold, links and bullets never show as symbols. */
export function unfinished(text: string): string {
  const cut = text.lastIndexOf('\n') + 1
  let line = text.slice(cut)
  if (/^\s*(?:[-•*]+|\d+\.?|#+)\s*$/.test(line)) line = ''
  line = line.replace(/\[[^\]]*(?:\](?:\([^)]*)?)?$/, '').replace(/\*+$/, '')
  if ((line.match(/\*\*/g)?.length ?? 0) % 2) line += '**'
  return text.slice(0, cut) + line
}

/** `data` fills in the {formulas} in an answer. What you typed yourself is left alone. */
export function Text({ text: raw, live = false, data, rich = true }: { text: string; live?: boolean; data?: Data; /** Off for what the player typed, which stays as written. */ rich?: boolean }) {
  const text = data ? fill(raw, data) : raw
  // Text that streamed in keeps its word spans afterwards, so the last words can finish fading.
  const [streamed] = useState(live)
  const each = streamed ? words : (s: string) => s
  const plain = rich ? (s: string) => <Rich text={s} wrap={each} /> : each
  const blocks: ReactNode[] = []
  let bullets: string[] = []
  const flush = () => {
    if (bullets.length) blocks.push(<ul key={blocks.length}>{bullets.map((b, i) => <li key={i}>{inline(b, plain)}</li>)}</ul>)
    bullets = []
  }
  for (const line of (live ? unfinished(text) : text).split('\n')) {
    const bullet = /^\s*(?:[-•*]|\d+\.)\s+(.*)$/.exec(line)
    if (bullet) { bullets.push(bullet[1]!); continue }
    flush()
    const head = /^(#+)\s+(.*)$/.exec(line.trim())
    // Two sizes of heading, as in the answer blocks: one for a section and one for a part of it.
    if (head) { const H = head[1]!.length <= 2 ? 'h3' : 'h4'; blocks.push(<H key={blocks.length}>{inline(head[2]!, plain)}</H>); continue }
    if (line.trim()) blocks.push(<p key={blocks.length}>{inline(line.replace(/^#+\s*/, ''), plain)}</p>)
  }
  flush()
  return <div className="text">{blocks}</div>
}
