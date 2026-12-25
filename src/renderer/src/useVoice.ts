import { useCallback, useEffect, useRef, useState } from 'react'

const api = window.companion
const RATE = 16_000
/** A recording left running this long was probably a slip of the key, so it's thrown away, not sent. */
const LONGEST = 60_000

export type VoiceState = 'idle' | 'recording' | 'working'
interface Recording { recorder: MediaRecorder; stream: MediaStream; chunks: Blob[]; timer: ReturnType<typeof setTimeout> }

/** What the app said, without the wrapping Electron puts around it. */
const reason = (e: unknown) => String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

/** One channel at the rate the voice model wants. The browser does the converting. */
async function samples(sound: Blob): Promise<Float32Array> {
  const audio = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await sound.arrayBuffer())
  return audio.getChannelData(0)
}

/**
 * Press once to record, again to send. The sound is turned into text on this PC and `onText` gets the words.
 * `note` says what went wrong, or how far a first-time download is.
 */
export function useVoice(onText: (text: string) => void | Promise<void>) {
  const [state, setState] = useState<VoiceState>('idle')
  const [note, setNote] = useState<string | null>(null)
  const now = useRef<VoiceState | 'starting'>('idle')
  const recording = useRef<Recording | null>(null)
  const send = useRef(onText)
  send.current = onText
  const set = (s: VoiceState) => { now.current = s; setState(s) }

  const finish = useCallback(async (keep: boolean) => {
    const r = recording.current
    if (!r) return
    recording.current = null
    clearTimeout(r.timer)
    const stopped = new Promise((done) => r.recorder.addEventListener('stop', done, { once: true }))
    r.recorder.stop()
    await stopped
    r.stream.getTracks().forEach((t) => t.stop())
    if (!keep) return set('idle')
    set('working')
    try {
      const text = await api.transcribe(await samples(new Blob(r.chunks, { type: r.recorder.mimeType })))
      // The answer can take a while, and the next recording shouldn't wait for it.
      set('idle')
      if (text) { setNote(null); await send.current(text) } else setNote('Didn’t catch that. Try again.')
    } catch (e) { set('idle'); setNote(reason(e)) }
  }, [])

  const start = useCallback(async () => {
    now.current = 'starting'
    setNote(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
      const recorder = new MediaRecorder(stream)
      const chunks: Blob[] = []
      recorder.addEventListener('dataavailable', (e) => { if (e.data.size) chunks.push(e.data) })
      recorder.start()
      recording.current = { recorder, stream, chunks, timer: setTimeout(() => void finish(false).then(() => setNote('Stopped listening after a minute. Nothing was sent.')), LONGEST) }
      set('recording')
      void api.voiceWarm()
    } catch {
      set('idle')
      setNote('Couldn’t use the microphone. Check that one is plugged in and that Windows lets desktop apps use it.')
    }
  }, [finish])

  /** Starts, or stops and sends. Does nothing while the last recording is still being read. */
  const toggle = useCallback(() => { if (now.current === 'idle') void start(); else if (now.current === 'recording') void finish(true) }, [start, finish])
  const cancel = useCallback(() => void finish(false), [finish])

  useEffect(() => api.onVoiceLoading((share) => { if (share < 1) setNote(`Downloading the voice model, ${Math.round(share * 100)}%. This only happens once.`); else setNote(null) }), [])
  useEffect(() => () => { void finish(false) }, [finish])

  return { state, note, toggle, cancel }
}
