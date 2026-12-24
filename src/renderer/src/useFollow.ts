import { useCallback, useEffect, useRef } from 'react'
import type { Message } from '../../shared/types'

const GLIDE_MS = 90

/**
 * Keeps the newest text in view while an answer streams in, gliding instead of
 * jumping. Scrolling up lets go, and returning to the bottom follows again.
 * Give the returned ref to the element that scrolls.
 */
export function useFollow(chat: string, messages: Message[], status: string | null) {
  const s = useRef({ el: null as HTMLElement | null, on: true, top: 0, frame: 0, time: 0, chat: '', count: 0 }).current

  const glide = useCallback((jump = false) => {
    const step = (now: number) => {
      s.frame = 0
      const el = s.el
      if (!el || !s.on) return
      const left = el.scrollHeight - el.clientHeight - el.scrollTop
      if (left <= 0) return
      const move = left * (1 - Math.exp(-Math.min(50, now - s.time) / GLIDE_MS))
      s.time = now
      el.scrollTop += Math.min(left, Math.max(1, move))
      s.top = el.scrollTop
      if (left > 1) s.frame = requestAnimationFrame(step)
    }
    if (!s.el || !s.on) return
    if (jump || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      s.el.scrollTop = s.el.scrollHeight
      s.top = s.el.scrollTop
    } else if (!s.frame) {
      s.time = performance.now()
      s.frame = requestAnimationFrame(step)
    }
  }, [s])

  const ref = useCallback((el: HTMLElement | null) => {
    s.el = el
    if (!el) return
    // Reopened with a chat already in it, so start at the end.
    if (s.count) { el.scrollTop = el.scrollHeight; s.top = el.scrollTop; s.on = true }
    const wheel = (e: WheelEvent) => { if (e.deltaY < 0 && el.scrollTop > 0) s.on = false }
    const scroll = () => {
      const left = el.scrollHeight - el.clientHeight - el.scrollTop
      // The glide only ever moves down, so moving up is the reader.
      if (el.scrollTop < s.top - 1 && left > 1) s.on = false
      else if (el.scrollTop > s.top && left < 8) s.on = true
      s.top = el.scrollTop
    }
    // The window or the question box changing size also moves the bottom.
    const size = new ResizeObserver(() => glide())
    size.observe(el)
    el.addEventListener('wheel', wheel, { passive: true })
    el.addEventListener('scroll', scroll, { passive: true })
    return () => {
      size.disconnect()
      cancelAnimationFrame(s.frame)
      s.frame = 0
      s.el = null
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('scroll', scroll)
    }
  }, [s, glide])

  useEffect(() => {
    if (!messages.length) { s.chat = chat; s.count = 0; return }
    const opened = s.chat !== chat
    if (opened || messages.length !== s.count) s.on = true
    s.chat = chat
    s.count = messages.length
    glide(opened)
  }, [chat, messages, status, s, glide])

  return ref
}
