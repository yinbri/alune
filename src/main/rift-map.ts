import fs from 'node:fs/promises'
import path from 'node:path'
import { BrowserWindow } from 'electron'
import { DIR } from './league/client'

const SOURCE = path.join(DIR, 'Game', 'DATA', 'FINAL', 'Maps', 'Shipping', 'Map11.wad.client')
/** Raise this when the drawing itself changes. */
const LOOK = 1
const SIZE = 4096

/** A detailed picture of Summoner's Rift, made on this PC from the player's own game files. It never leaves the PC. */
export class RiftMap {
  private ready?: Promise<string | null>
  constructor(private folder: string, private painter: string, private playing: () => boolean) {}
  /** The picture as a data address, or null when it can't be made, such as without League installed. */
  get(): Promise<string | null> {
    // Without a picture it tries again next time.
    return this.ready ??= this.find().catch((e: Error) => { console.error('Map picture:', e.message); return null }).then((p) => { if (!p) this.ready = undefined; return p })
  }
  private async find() {
    const game = await fs.stat(SOURCE).catch(() => null)
    if (!game) return null
    // A patch can change the map, so each version of the game file gets its own picture.
    const name = `rift-${LOOK}-${game.size}-${Math.round(game.mtimeMs)}.webp`, file = path.join(this.folder, name)
    const saved = await fs.readFile(file).catch(() => null)
    // Drawing uses the graphics card, so it waits until a game is over.
    if (!saved && this.playing()) return null
    const picture = saved ?? await this.paint()
    if (!saved) {
      await fs.mkdir(this.folder, { recursive: true })
      await fs.writeFile(`${file}.part`, picture)
      await fs.rename(`${file}.part`, file)
      for (const old of await fs.readdir(this.folder)) if (/^rift-[\d-]+\.webp$/.test(old) && old !== name) await fs.rm(path.join(this.folder, old), { force: true })
    }
    return `data:image/webp;base64,${picture.toString('base64')}`
  }
  private async paint(): Promise<Buffer> {
    const w = new BrowserWindow({ show: false, webPreferences: { preload: this.painter, sandbox: false, backgroundThrottling: false } })
    let timer: NodeJS.Timeout | undefined
    try {
      const done = new Promise<Buffer>((yes, no) => {
        timer = setTimeout(() => no(new Error('Took too long')), 60_000)
        w.webContents.ipc.once('drawn', (_e, bytes: Uint8Array | null, error?: string) => (bytes ? yes(Buffer.from(bytes)) : no(new Error(error))))
        w.webContents.once('render-process-gone', () => no(new Error('The painter stopped')))
        w.once('closed', () => no(new Error('The painter was closed')))
      })
      done.catch(() => {})
      await w.loadURL('about:blank')
      w.webContents.send('draw', SOURCE, SIZE)
      return await done
    } finally { clearTimeout(timer); if (!w.isDestroyed()) w.destroy() }
  }
}
