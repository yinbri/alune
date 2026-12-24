/** One finished game in the League client's format, with made-up players. You are Ahri. */
export function rawGame(gameId: number, remake = false, tweak: { win?: boolean; champion?: number; kills?: number; deaths?: number; others?: number[]; items?: number[] } = {}) {
  const win = tweak.win ?? true
  const stats = (i: number) => ({
    win: i < 5 === win, gameEndedInEarlySurrender: remake, champLevel: 16, kills: i === 0 ? (tweak.kills ?? 7) : 2, deaths: i === 0 ? (tweak.deaths ?? 2) : 3, assists: 5,
    totalMinionsKilled: 190 - i * 9, neutralMinionsKilled: 10, goldEarned: 12_000 - i * 420, totalDamageDealtToChampions: 24_000 - i * 1700, visionScore: 20 + i,
    ...Object.fromEntries((tweak.items ?? [3118]).map((x, n) => [`item${n}`, x])),
  })
  return {
    gameId, gameCreation: gameId * 1000, gameDuration: 1800, gameVersion: '16.24.1', queueId: 420,
    participantIdentities: Array.from({ length: 10 }, (_, i) => ({ participantId: i + 1, player: { puuid: i ? `p${i}` : 'me', gameName: i ? `Stranger${i}` : 'Tester' } })),
    participants: Array.from({ length: 10 }, (_, i) => ({ participantId: i + 1, teamId: i < 5 ? 100 : 200, championId: i === 0 ? (tweak.champion ?? 103) : (tweak.others?.[i - 1] ?? 238), stats: stats(i) })),
    teams: [{ teamId: 100, dragonKills: 3, baronKills: 1, towerKills: 8 }, { teamId: 200, dragonKills: 1, baronKills: 0, towerKills: 3 }],
  }
}
