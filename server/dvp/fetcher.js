/**
 * DVP Fetcher — pulls live data from the NBA Stats API.
 *
 * All endpoints are the official stats.nba.com public API.
 * We spoof browser headers to avoid 403s (same headers any browser sends
 * when visiting stats.nba.com).
 *
 * Key endpoints used:
 *  - /stats/commonallplayers  → player directory with positions
 *  - /stats/playergamelogs    → per-player per-game box scores
 *  - /stats/scoreboard        → today's slate with matchups
 */

import axios from 'axios';

const BASE = 'https://stats.nba.com/stats';

// Headers required to avoid 403 from stats.nba.com
const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ' +
    'AppleWebKit/537.36 (KHTML, like Gecko) ' +
    'Chrome/120.0.0.0 Safari/537.36',
  'Referer': 'https://www.nba.com/',
  'Origin': 'https://www.nba.com',
  'Accept': 'application/json, text/plain, */*',
  'Accept-Language': 'en-US,en;q=0.9',
  'x-nba-stats-origin': 'stats',
  'x-nba-stats-token': 'true',
};

const http = axios.create({ baseURL: BASE, headers: HEADERS, timeout: 30000 });

/**
 * Parse the resultSets format the NBA API uses into an array of plain objects.
 * resultSets[0].headers = ['PLAYER_ID', 'PLAYER_NAME', ...]
 * resultSets[0].rowSet  = [[12345, 'LeBron James', ...], ...]
 */
function parseResultSet(resultSet) {
  const { headers, rowSet } = resultSet;
  return rowSet.map(row =>
    Object.fromEntries(headers.map((h, i) => [h, row[i]]))
  );
}

/** Returns current NBA season string like "2024-25". */
export function currentSeason() {
  const now = new Date();
  const yr = now.getMonth() >= 9 ? now.getFullYear() : now.getFullYear() - 1;
  return `${yr}-${String(yr + 1).slice(-2)}`;
}

/**
 * Fetch all active NBA players with their positions and team.
 * Returns Map<playerId, { name, position, teamId, teamName }>
 */
export async function fetchPlayers(season = currentSeason()) {
  const { data } = await http.get('/commonallplayers', {
    params: {
      IsOnlyCurrentSeason: 1,
      LeagueID: '00',
      Season: season,
    },
  });

  const rows = parseResultSet(data.resultSets[0]);
  const players = {};

  for (const r of rows) {
    players[r.PERSON_ID] = {
      id: r.PERSON_ID,
      name: r.DISPLAY_FIRST_LAST,
      teamId: r.TEAM_ID,
      teamName: r.TEAM_NAME || r.TEAM_ABBREVIATION,
      teamAbbr: r.TEAM_ABBREVIATION,
    };
  }

  return players;
}

/**
 * Fetch player position data from the league roster endpoint.
 * Returns Map<playerId, position> — 'G' | 'F' | 'C' | 'G-F' | 'F-C'
 */
export async function fetchPlayerPositions(season = currentSeason()) {
  const { data } = await http.get('/leaguedashplayerstats', {
    params: {
      Season: season,
      SeasonType: 'Regular Season',
      PerMode: 'PerGame',
      MeasureType: 'Base',
      LastNGames: 0,
      LeagueID: '00',
    },
  });

  const rows = parseResultSet(data.resultSets[0]);
  const positions = {};
  for (const r of rows) {
    if (r.PLAYER_ID && r.START_POSITION) {
      positions[r.PLAYER_ID] = r.START_POSITION || 'F';
    }
  }
  return positions;
}

/**
 * Fetch all player game logs for the last N games (or full season).
 * Returns array of raw game log rows.
 *
 * Each row has: PLAYER_ID, PLAYER_NAME, TEAM_ID, TEAM_ABBREVIATION,
 * GAME_DATE, MATCHUP, WL, MIN, PTS, REB, AST, STL, BLK, TOV, FG3M, PLUS_MINUS,
 * and a computed OPP_TEAM_ID / OPP_TEAM_ABBR we derive from MATCHUP.
 */
export async function fetchPlayerGameLogs(season = currentSeason(), lastNGames = 25) {
  const { data } = await http.get('/playergamelogs', {
    params: {
      Season: season,
      SeasonType: 'Regular Season',
      LastNGames: lastNGames,
      LeagueID: '00',
    },
  });

  const rows = parseResultSet(data.resultSets[0]);

  // Derive opponent team abbreviation from MATCHUP field ("BOS vs. MIA" or "BOS @ MIA")
  return rows.map(r => {
    const parts = r.MATCHUP.split(/\s+(?:vs\.|@)\s+/);
    const playerTeamAbbr = r.TEAM_ABBREVIATION;
    const oppAbbr = parts[0] === playerTeamAbbr ? parts[1] : parts[0];
    return { ...r, OPP_TEAM_ABBR: oppAbbr };
  });
}

/**
 * Fetch today's NBA scoreboard — returns list of upcoming/live games.
 * Each game: { gameId, homeTeam, awayTeam, status, startTimeUTC }
 */
export async function fetchTodayGames() {
  const today = new Date().toLocaleDateString('en-US', {
    month: '2-digit',
    day: '2-digit',
    year: 'numeric',
  }); // MM/DD/YYYY

  const { data } = await http.get('/scoreboardv2', {
    params: {
      GameDate: today,
      LeagueID: '00',
      DayOffset: 0,
    },
  });

  const gameHeader = parseResultSet(data.resultSets[0]);

  return gameHeader.map(g => ({
    gameId: g.GAME_ID,
    gameDateEst: g.GAME_DATE_EST,
    status: g.GAME_STATUS_TEXT,
    homeTeamId: g.HOME_TEAM_ID,
    visitorTeamId: g.VISITOR_TEAM_ID,
  }));
}

/**
 * Build a teamAbbr → teamId lookup from game logs.
 */
export function buildTeamLookup(logs) {
  const teams = {};
  for (const log of logs) {
    if (!teams[log.TEAM_ID]) {
      teams[log.TEAM_ID] = {
        id: log.TEAM_ID,
        abbr: log.TEAM_ABBREVIATION,
        name: log.TEAM_ABBREVIATION,
      };
    }
  }
  return teams;
}
