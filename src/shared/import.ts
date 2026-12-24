import type { BuildCard, Icon, ItemsToImport, RunesToImport } from './types'

const id = (i: Icon) => Number(/\/item\/(\d+)\.png/.exec(i.icon)?.[1])
const title = (c: BuildCard, role: string) => `${c.champion.name} ${role}${c.against ? ` into ${c.against.name}` : ''}`

/** The card's runes, ready to import. Null on cards saved before the app kept rune ids. */
export const runesOf = (c: BuildCard, role: string): RunesToImport | null => (c.runes?.ids ? { title: title(c, role), ...c.runes.ids } : null)

/** The card's items as shop sections, in the order you'd buy them. */
export function itemsOf(c: BuildCard, role: string): ItemsToImport | null {
  const blocks = [
    { title: 'Start', items: c.starter?.items ?? [] }, { title: 'Boots', items: c.boots?.items ?? [] },
    ...c.core.map((s, i) => ({ title: i ? `Core, option ${i + 1}` : 'Core', items: s.items })),
    ...c.later.map((l) => ({ title: l.slot, items: l.options.flatMap((o) => o.items).filter((x, i, all) => all.findIndex((y) => y.icon === x.icon) === i) })),
  ].map((b) => ({ title: b.title, items: b.items.map(id).filter(Boolean) })).filter((b) => b.items.length)
  return blocks.length ? { champion: c.champion.name, title: title(c, role), blocks } : null
}
