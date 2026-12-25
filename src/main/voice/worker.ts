import { parentPort, workerData } from 'node:worker_threads'
import { env, pipeline } from '@huggingface/transformers'
import type { FromEngine, ToEngine } from './transcriber'

/** Small enough to answer in under a second on a normal PC, and good enough for a spoken question. English only. */
const MODEL = 'onnx-community/whisper-base.en'
const say = (m: FromEngine) => parentPort!.postMessage(m)

env.cacheDir = (workerData as { folder: string }).folder
let model: ReturnType<typeof load> | undefined
function load() {
  const sizes = new Map<string, [loaded: number, total: number]>()
  return pipeline('automatic-speech-recognition', MODEL, {
    dtype: 'q8',
    // Only a first-time download reports sizes. Reading from disk says nothing.
    progress_callback: (p: any) => {
      if (p.status !== 'progress' || !p.total) return
      sizes.set(p.file, [p.loaded, p.total])
      const [loaded, total] = [...sizes.values()].reduce(([a, b], [l, t]) => [a + l, b + t], [0, 0])
      say({ loading: Math.min(1, loaded / total) })
    },
  })
}

parentPort!.on('message', async ({ id, pcm }: ToEngine) => {
  try {
    const asr = await (model ??= load())
    if (!pcm) return say({ id, text: '' })
    const out = await asr(pcm)
    say({ id, text: (Array.isArray(out) ? out[0]?.text : out.text) ?? '' })
  } catch (e) {
    // A failed download is tried again next time.
    model = undefined
    say({ id, error: (e as Error).message })
  }
})
