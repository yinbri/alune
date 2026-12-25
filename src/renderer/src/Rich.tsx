import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { type Kind, mark, nameFinder } from '../../shared/stats'
import type { AbilityPiece, Pictures } from '../../shared/types'
import baron from './assets/riot/baron.png'
import dragon from './assets/riot/dragon.png'
import grub from './assets/riot/grub.png'
import herald from './assets/riot/riftherald.png'
import goldcoins from './assets/riot/stats/goldcoins.png'
import scalead from './assets/riot/stats/scalead.png'
import scaleah from './assets/riot/stats/scaleah.png'
import scaleap from './assets/riot/stats/scaleap.png'
import scaleapen from './assets/riot/stats/scaleapen.png'
import scalearmor from './assets/riot/stats/scalearmor.png'
import scaleas from './assets/riot/stats/scaleas.png'
import scalecrit from './assets/riot/stats/scalecrit.png'
import scalehealshield from './assets/riot/stats/scalehealshield.png'
import scalehealth from './assets/riot/stats/scalehealth.png'
import scalels from './assets/riot/stats/scalels.png'
import scalemana from './assets/riot/stats/scalemana.png'
import scalempen from './assets/riot/stats/scalempen.png'
import scalemr from './assets/riot/stats/scalemr.png'
import scalems from './assets/riot/stats/scalems.png'
import tower from './assets/riot/tower.png'

/**
 * Every picture here is the game's own: the stat icons it puts in its tooltips, and its map icons. Nothing is drawn by the app.
 * A kind with no entry has no icon in the game either, such as a damage type, and is told apart by its color alone.
 */
const SIGN: Partial<Record<Kind | NonNullable<AbilityPiece['kind']>, string>> = {
  ad: scalead, ap: scaleap, apen: scaleapen, mpen: scalempen, speed: scaleas, health: scalehealth, mana: scalemana, armor: scalearmor, mr: scalemr, move: scalems,
  crit: scalecrit, vamp: scalels, haste: scaleah, heal: scalehealshield, gold: goldcoins, turret: tower, dragon, baron, herald, grubs: grub,
}

let loading: Promise<Pictures> | undefined
let loaded: Pictures | null = null
// One pattern holds every champion and item name, so it is built once for the window.
let finder: ReturnType<typeof nameFinder> | undefined
/** Every champion and item picture, fetched once for the whole window. */
function usePictures(): Pictures | null {
  const [pics, setPics] = useState(loaded)
  useEffect(() => {
    if (pics) return
    let current = true
    loading ??= window.companion.pictures().catch((e) => { loading = undefined; throw e })
    loading.then((p) => { loaded = p; if (current) setPics(p) }, () => {})
    return () => { current = false }
  }, [pics])
  return pics
}

/**
 * Text about the game with its stats in their own colors, each with a small sign, and a picture beside every champion and item it names.
 * `wrap` draws the plain words, so text that is still streaming in can fade in word by word.
 */
export function Rich({ text, wrap = (s) => s }: { text: string; wrap?: (s: string) => ReactNode }) {
  const pics = usePictures()
  const names = useMemo(() => pics && (finder ??= nameFinder({ champions: Object.values(pics.champions).map((c) => c.name), items: Object.values(pics.items).map((i) => i.name) })), [pics])
  return <>{mark(text, names).map((p, i) => {
    if ('kind' in p) { const sign = SIGN[p.kind]; return <span key={i} className={`st st-${p.kind}`}>{sign && <img src={sign} alt="" width={16} height={16} />}{wrap(p.text)}</span> }
    const icon = 'champion' in p ? pics?.champions[p.champion.toLowerCase()] : 'item' in p ? pics?.items[p.item.toLowerCase()] : undefined
    return icon ? <span key={i} className="st st-name"><img src={icon.icon} alt="" width={18} height={18} />{wrap(p.text)}</span> : <span key={i}>{wrap(p.text)}</span>
  })}</>
}

/**
 * An ability's tooltip as the game marks it up: each stretch already says what it is about, so nothing is guessed from the words.
 * Plain stretches still get pictures for the champions and items they name.
 */
export function Tooltip({ pieces }: { pieces: AbilityPiece[] }) {
  return <>{pieces.map((p, i) => {
    if (!p.kind) return <Rich key={i} text={p.text} />
    const sign = SIGN[p.kind]
    return <span key={i} className={`st st-${p.kind}`}>{sign && <img src={sign} alt="" width={16} height={16} />}{p.text}</span>
  })}</>
}
