import { useEffect, useRef, useState } from 'react'
import type { Message } from '../../shared/types'

const api = window.companion

/** Follows one conversation as it streams in. Used by the main window and the overlay. */
export function useChat(id: string, onDone?: () => void) {
  const [messages, setMessages] = useState<Message[]>([])
  const [status, setStatus] = useState<string | null>(null)
  const latest = useRef({ id, onDone })
  latest.current = { id, onDone }

  useEffect(() => {
    let lastItem: string | undefined
    return api.onChat((e) => {
      if (e.type === 'start') setStatus('Thinking')
      else if (e.type === 'status') setStatus(e.text)
      else if (e.type === 'done') { setStatus(null); latest.current.onDone?.() }
      if (e.conversationId !== latest.current.id || e.type === 'status') return
      const sameItem = e.type === 'text' && lastItem === e.itemId
      lastItem = e.type === 'text' ? e.itemId : undefined
      setMessages((old) => {
        if (e.type === 'start') return [...old, { role: 'user', parts: [{ kind: 'text', text: e.question }] }, { role: 'assistant', parts: [] }]
        const last = old.at(-1)
        if (last?.role !== 'assistant') return old
        const parts = [...last.parts]
        const tail = parts.at(-1)
        if (e.type === 'card') parts.push({ kind: 'card', card: e.card })
        else if (e.type === 'data') parts.push({ kind: 'data', name: e.name, data: e.data })
        else if (e.type === 'text') {
          if (sameItem && tail?.kind === 'text') parts[parts.length - 1] = { kind: 'text', text: tail.text + e.delta }
          else parts.push({ kind: 'text', text: e.delta })
        }
        return [...old.slice(0, -1), { ...last, parts, ...(e.type === 'done' && e.error && { error: e.error }) }]
      })
    })
  }, [])

  return { messages, setMessages, status }
}
