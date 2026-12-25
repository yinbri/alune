import { ipcRenderer } from 'electron'
import { draw } from './draw'

/** Runs in a hidden window of its own, so the app stays quick while the map is drawn. */
ipcRenderer.once('draw', (_e, file: string, size: number) => {
  draw(file, size).then(async (b) => ipcRenderer.send('drawn', new Uint8Array(await b.arrayBuffer())), (e: Error) => ipcRenderer.send('drawn', null, e.message))
})
