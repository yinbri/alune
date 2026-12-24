import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import https from 'node:https'
import path from 'node:path'
import { rawGame } from './mock-client.ts'

/** A stand-in League client: a lockfile plus an https server with a made-up player. Returns the folder to use as LEAGUE_DIR. */
export async function serveClient(dir: string) {
  fs.mkdirSync(dir, { recursive: true })
  const [key, cert] = [path.join(dir, 'key.pem'), path.join(dir, 'cert.pem')]
  if (!fs.existsSync(cert)) execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '365', '-keyout', key, '-out', cert, '-subj', '//CN=127.0.0.1'], { stdio: 'ignore' })
  let picking = false
  // Rune pages can be added and deleted, like in the real client. The first one is the player's own.
  let runePages: { id: number; name: string; isDeletable: boolean; [more: string]: unknown }[] = [{ id: 1, name: 'My page', isDeletable: true }]
  let nextId = 2, room = 3
  const writes: string[] = []
  const answer = (url: string): unknown => {
    if (/match-history\/v1\/games\/\d+/.test(url)) return { ...rawGame(Number(url.split('/').pop()), false, { win: !url.endsWith('2') }), gameCreation: Date.now() - Number(url.split('/').pop()) * 7_200_000 }
    if (url.includes('match-history')) return { games: { games: [1, 2, 3].map((gameId) => ({ gameId, gameType: 'MATCHED_GAME' })) } }
    if (url === '/lol-perks/v1/pages') return runePages
    if (url.includes('current-summoner')) return { puuid: 'me', gameName: 'Sample Player', tagLine: 'NA1', profileIconId: 29, summonerLevel: 214 }
    if (url.includes('ranked')) return { queueMap: { RANKED_SOLO_5x5: { tier: 'GOLD', division: 'II', leaguePoints: 47, wins: 38, losses: 33 } } }
    if (url.includes('mastery')) return [{ championId: 103, championLevel: 12, championPoints: 214_300 }]
    if (url.includes('queues')) return [{ id: 420, name: 'Ranked Solo/Duo' }]
    if (url.includes('champ-select') && picking) return { localPlayerCellId: 0, myTeam: [{ cellId: 0, championId: 103, assignedPosition: 'middle' }], theirTeam: [{ cellId: 5, championId: 238 }] }
    return null
  }
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (req, res) => {
    const url = req.url ?? ''
    if (req.method !== 'GET') {
      writes.push(`${req.method} ${url}`)
      let sent = ''
      req.on('data', (d) => { sent += d }).on('end', () => {
        if (req.method === 'DELETE') { runePages = runePages.filter((p) => !url.endsWith(`/${p.id}`)); return res.writeHead(204).end() }
        if (runePages.length >= room) return res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ message: 'Max pages reached' }))
        const page = { ...JSON.parse(sent), id: nextId++, isDeletable: true }
        runePages.push(page)
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(page))
      })
      return
    }
    const body = answer(url)
    res.writeHead(body ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  fs.writeFileSync(path.join(dir, 'lockfile'), `LeagueClient:1:${(server.address() as { port: number }).port}:sample:https`)
  return { pages: () => runePages, writes, fill: () => { room = runePages.length }, pick: () => { picking = true }, close: () => { server.closeAllConnections(); server.close() } }
}
