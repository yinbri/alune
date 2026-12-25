import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { fill, whyNot } from '../src/main/data/spells'

// Measures how much of the game the tooltip reader covers. Needs a folder of downloaded game files: SPELL_DATA=<folder> npm test.
const dir = process.env.SPELL_DATA
test.skipIf(!dir)('most abilities fill in for certain', () => {
  const read = (f: string) => JSON.parse(fs.readFileSync(path.join(dir!, f), 'utf8'))
  const full = read('full.json').data as Record<string, { name: string; partype: string; spells: { maxrank: number }[] }>
  const why = new Map<string, string[]>(), stats = new Map<string, string[]>()
  let done = 0, all = 0
  const lines: string[] = []
  const console = { log: (...a: unknown[]) => { lines.push(a.join(' ')) } }
  const show = (process.env.SPELL_SHOW ?? '').toLowerCase().split(',')
  for (const [id, dd] of Object.entries(full)) {
    const v1 = read(`${id.toLowerCase()}.json`), bin = read(`${id.toLowerCase()}.bin.json`) as Record<string, any>
    const record = Object.values(bin).find((x) => x?.__type === 'CharacterRecord')
    v1.spells.forEach((s: any, i: number) => {
      const spell = bin[record?.spells?.[i]]?.mSpell
      for (const c of Object.entries(spell?.mSpellCalculations ?? {})) JSON.stringify(c[1], (k, v) => { if (v && typeof v === 'object' && String(v.__type).startsWith('StatBy')) { const key = `${v.mStat ?? 0}/${v.mStatFormula ?? 0}`; stats.set(key, [...(stats.get(key) ?? []), `${id}${'QWER'[i]}:${c[0]}`]) } return v })
      const other = (name: string) => Object.entries(bin).find(([k, v]) => k.toLowerCase().endsWith(`/${name.toLowerCase()}`) && v?.__type === 'SpellObject')?.[1]?.mSpell
      const raw = { tooltip: s.dynamicDescription, ranks: dd.spells[i]?.maxrank ?? 5, resource: dd.partype, effects: s.effectAmounts, cost: s.costCoefficients, cooldown: s.cooldownCoefficients, recharge: s.ammo?.ammoRechargeTime, spell, other }
      const out = fill(raw)
      all++
      if (out) done++; else { const r = whyNot(raw) ?? 'other'; why.set(r, [...(why.get(r) ?? []), `${id}${'QWER'[i]}`]) }
      if (show.includes(id.toLowerCase())) console.log(`${id} ${'QWER'[i]}: ${out ? out.map((p) => (p.kind ? `[${p.kind}:${p.text}]` : p.text)).join('') : `-- ${whyNot(raw)}`}\n`)
    })
  }
  console.log(`filled ${done} of ${all} (${Math.round((done / all) * 100)}%)`)
  for (const [r, l] of [...why].sort((a, b) => b[1].length - a[1].length).slice(0, 45)) console.log(String(l.length).padStart(4), r, '|', l.slice(0, 6).join(' '))
  for (const [k, l] of [...stats].sort((a, b) => b[1].length - a[1].length)) console.log('stat', k, l.length, '|', l.slice(0, 14).join(' '))
  fs.writeFileSync(path.join(dir!, 'coverage.txt'), lines.join('\n'))
  expect(done / all).toBeGreaterThan(0.3)
})
