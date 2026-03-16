/**
 * DVP Calculator — core algorithm.
 *
 * Defense vs. Position (DVP) answers:
 *   "When Player X (a Guard) faces Team Y, how many fantasy points does Team Y
 *    typically allow to Guards?"
 *
 * Algorithm:
 *   1. Normalise each player game log into a fantasy score (DraftKings NBA scoring).
 *   2. For each game log, look up the player's position and the opposing team.
 *   3. Group: position → opponent team → list of fantasy scores.
 *   4. Aggregate: mean + sample size per (position, team) pair.
 *   5. Rank teams worst-to-best at defending each position (higher avg = worse defence = value).
 *   6. Score today's matchups: player_season_avg × dvp_multiplier.
 */

// ─── Fantasy scoring (DraftKings NBA) ───────────────────────────────────────

/** Compute DraftKings NBA fantasy points from a stat line. */
export function dkFantasyPoints(row) {
  const pts = (row.PTS || 0) * 1.0;
  const reb = (row.REB || 0) * 1.25;
  const ast = (row.AST || 0) * 1.5;
  const stl = (row.STL || 0) * 2.0;
  const blk = (row.BLK || 0) * 2.0;
  const tov = (row.TOV || 0) * -0.5;
  const fg3 = (row.FG3M || 0) * 0.5;

  const base = pts + reb + ast + stl + blk + tov + fg3;

  // Bonus: Double-Double (≥2 stats ≥10)
  const stats10 = [row.PTS, row.REB, row.AST, row.STL, row.BLK].filter(v => v >= 10);
  const ddBonus = stats10.length >= 2 ? 1.5 : 0;
  const tdBonus = stats10.length >= 3 ? 3.0 : 0; // Triple-double adds on top

  return parseFloat((base + ddBonus + tdBonus).toFixed(2));
}

// ─── Position normalisation ──────────────────────────────────────────────────

const POSITION_MAP = {
  G: 'G', PG: 'G', SG: 'G', 'G-F': 'G',
  F: 'F', SF: 'F', PF: 'F', 'F-G': 'F', 'F-C': 'F',
  C: 'C', 'C-F': 'C',
};

export const POSITIONS = ['G', 'F', 'C'];

/** Normalise any position string to G / F / C. */
export function normalisePosition(pos) {
  if (!pos) return 'F';
  return POSITION_MAP[pos.toUpperCase().trim()] || 'F';
}

// ─── DVP Ranking ─────────────────────────────────────────────────────────────

/**
 * Build DVP rankings from raw player game logs.
 *
 * @param {object[]} logs       - Raw game log rows (from fetcher)
 * @param {object}   players    - playerId → { position, ... }
 * @param {object}   positions  - playerId → raw position string
 * @returns {object} dvpRankings — position → sorted array of team objects
 */
export function buildDvpRankings(logs, players, positions) {
  // position → teamAbbr → [ fantasyScore ]
  const buckets = {};
  for (const pos of POSITIONS) buckets[pos] = {};

  for (const log of logs) {
    const playerId = log.PLAYER_ID;
    const oppAbbr = log.OPP_TEAM_ABBR;
    if (!oppAbbr) continue;

    // Determine position
    const rawPos = positions[playerId] || (players[playerId] && players[playerId].position);
    const pos = normalisePosition(rawPos);
    const fpts = dkFantasyPoints(log);

    if (!buckets[pos][oppAbbr]) buckets[pos][oppAbbr] = [];
    buckets[pos][oppAbbr].push(fpts);
  }

  // Aggregate and rank
  const rankings = {};
  for (const pos of POSITIONS) {
    const entries = Object.entries(buckets[pos]).map(([abbr, scores]) => {
      const avg = scores.reduce((s, v) => s + v, 0) / scores.length;
      return {
        teamAbbr: abbr,
        avgFptsAllowed: parseFloat(avg.toFixed(2)),
        sample: scores.length,
      };
    });

    // Sort descending — teams that allow the MOST fpts first (best exploit targets)
    entries.sort((a, b) => b.avgFptsAllowed - a.avgFptsAllowed);

    // Assign rank + tier
    entries.forEach((e, i) => {
      e.rank = i + 1;
      e.tier = i < 10 ? 'EXPLOITABLE' : i < 20 ? 'AVERAGE' : 'STRONG';
    });

    rankings[pos] = entries;
  }

  return rankings;
}

// ─── Player season averages ───────────────────────────────────────────────────

/**
 * Compute per-player season averages (fpts + key stats) from logs.
 * Returns Map<playerId, { avgFpts, avgPts, avgReb, avgAst, games }>
 */
export function buildPlayerAverages(logs) {
  const playerData = {};

  for (const log of logs) {
    const id = log.PLAYER_ID;
    if (!playerData[id]) {
      playerData[id] = {
        playerId: id,
        name: log.PLAYER_NAME,
        teamAbbr: log.TEAM_ABBREVIATION,
        teamId: log.TEAM_ID,
        fptsList: [],
        ptsList: [],
        rebList: [],
        astList: [],
      };
    }
    const d = playerData[id];
    d.fptsList.push(dkFantasyPoints(log));
    d.ptsList.push(log.PTS || 0);
    d.rebList.push(log.REB || 0);
    d.astList.push(log.AST || 0);
  }

  const avg = arr => parseFloat((arr.reduce((s, v) => s + v, 0) / arr.length).toFixed(2));

  return Object.fromEntries(
    Object.entries(playerData).map(([id, d]) => [
      id,
      {
        playerId: d.playerId,
        name: d.name,
        teamAbbr: d.teamAbbr,
        teamId: d.teamId,
        avgFpts: avg(d.fptsList),
        avgPts: avg(d.ptsList),
        avgReb: avg(d.rebList),
        avgAst: avg(d.astList),
        games: d.fptsList.length,
      },
    ])
  );
}

// ─── Betting angles ───────────────────────────────────────────────────────────

/**
 * Score and rank today's betting angles.
 *
 * Logic:
 *  - For each player on teams playing today, look up the opponent's DVP rank
 *    at the player's position.
 *  - Compute an "angle score":
 *      angle = player_avg_fpts * dvp_multiplier * min_filter
 *    where dvp_multiplier = (31 - dvpRank) / 30  (rank 1 = worst defence = 1.0, rank 30 = 0.033)
 *  - Only include players averaging ≥ 15 fpts with ≥ 5 games.
 *  - Return top 20 sorted by angle score.
 *
 * @param {object[]} todayGames      - from fetcher.fetchTodayGames()
 * @param {object}   playerAverages  - from buildPlayerAverages()
 * @param {object}   dvpRankings     - from buildDvpRankings()
 * @param {object}   positions       - playerId → raw position string
 * @returns {object[]} angles sorted by angle score
 */
export function buildAngles(todayGames, playerAverages, dvpRankings, positions) {
  // Build set of teamIds playing today, and their opponent
  const todayMatchups = {};
  for (const g of todayGames) {
    todayMatchups[g.homeTeamId] = { oppTeamId: g.visitorTeamId, game: g };
    todayMatchups[g.visitorTeamId] = { oppTeamId: g.homeTeamId, game: g };
  }

  const angles = [];

  for (const [playerId, avg] of Object.entries(playerAverages)) {
    if (avg.avgFpts < 15 || avg.games < 5) continue;

    const matchup = todayMatchups[avg.teamId];
    if (!matchup) continue; // player's team not playing today

    const rawPos = positions[playerId];
    const pos = normalisePosition(rawPos);
    const posRankings = dvpRankings[pos] || [];

    // Find opponent's DVP entry by teamId — need abbr lookup
    const oppEntry = posRankings.find(e => {
      // Match by oppTeamId via playerAverages cross-reference
      // We use abbr matching since dvp rankings store abbr
      return matchupOpponentAbbr(matchup, playerAverages) === e.teamAbbr;
    }) || posRankings.find(e => true); // fallback: don't penalise missing data

    if (!oppEntry) continue;

    const totalTeams = posRankings.length || 30;
    // dvp_multiplier: 1.0 for rank 1 (worst defence), 0 for rank totalTeams (best)
    const dvpMultiplier = (totalTeams + 1 - oppEntry.rank) / totalTeams;

    // angle score blends player quality with matchup softness
    const angleScore = parseFloat((avg.avgFpts * dvpMultiplier).toFixed(2));

    angles.push({
      playerId,
      playerName: avg.name,
      teamAbbr: avg.teamAbbr,
      position: pos,
      avgFpts: avg.avgFpts,
      avgPts: avg.avgPts,
      avgReb: avg.avgReb,
      avgAst: avg.avgAst,
      games: avg.games,
      oppTeamAbbr: oppEntry.teamAbbr,
      dvpRank: oppEntry.rank,
      dvpTier: oppEntry.tier,
      dvpAvgAllowed: oppEntry.avgFptsAllowed,
      dvpMultiplier: parseFloat(dvpMultiplier.toFixed(3)),
      angleScore,
      confidence: oppEntry.sample >= 10 ? 'HIGH' : oppEntry.sample >= 5 ? 'MEDIUM' : 'LOW',
    });
  }

  // Sort by angleScore descending, take top 30
  return angles
    .sort((a, b) => b.angleScore - a.angleScore)
    .slice(0, 30);
}

/** Helper: derive opp team abbr from a matchup object given playerAverages lookup. */
function matchupOpponentAbbr(matchup, playerAverages) {
  // Find any player on the opp team to get their abbr
  for (const avg of Object.values(playerAverages)) {
    if (avg.teamId === matchup.oppTeamId) return avg.teamAbbr;
  }
  return null;
}
