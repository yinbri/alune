import { useEffect, useState } from 'react'
import type { Pictures } from '../../shared/types'

let loading: Promise<Pictures> | undefined
/** Loaded once, and only when an answer needs it. */
export function usePictures(needed: boolean) {
  const [pics, setPics] = useState<Pictures | null>(null)
  useEffect(() => {
    if (!needed) return
    let current = true
    loading ??= window.companion.pictures().catch((e) => { loading = undefined; throw e })
    loading.then((p) => { if (current) setPics(p) }, () => {})
    return () => { current = false }
  }, [needed])
  return pics
}
/** An ability is named by its champion and key, as in "Ahri Q". */
export function abilityOf(pics: Pictures | null, name: string) {
  const m = /^(.+?)\s+(passive|[pqwer])$/i.exec(name.trim())
  const kit = m && pics?.abilities && Object.hasOwn(pics.abilities, m[1]!.toLowerCase()) ? pics.abilities[m[1]!.toLowerCase()] : undefined
  return kit?.['PQWER'.indexOf(m![2]![0]!.toUpperCase())]
}
