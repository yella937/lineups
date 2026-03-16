/**
 * DVP Scheduler — orchestrates the full data refresh pipeline.
 *
 * Refresh steps:
 *   1. Fetch player directory + positions from NBA Stats API
 *   2. Fetch player game logs (last 25 games for recency-weighted DVP)
 *   3. Build player season averages
 *   4. Build DVP rankings (position × team)
 *   5. Fetch today's slate and compute betting angles
 *   6. Persist to disk
 *
 * Runs automatically:
 *   - On startup (if cache is stale or missing)
 *   - Daily at 09:00 ET (after night games are finalised)
 *   - On demand via POST /api/dvp/refresh
 */

import cron from 'node-cron';
import {
  fetchPlayers,
  fetchPlayerPositions,
  fetchPlayerGameLogs,
  fetchTodayGames,
  buildTeamLookup,
} from './fetcher.js';
import {
  buildDvpRankings,
  buildPlayerAverages,
  buildAngles,
} from './calculator.js';
import {
  getStore,
  setStatus,
  setPlayers,
  setTeams,
  setPlayerLogs,
  setDvpRankings,
  setAngles,
  markRefreshed,
  persist,
  hydrate,
  isStale,
} from './store.js';

let refreshInProgress = false;

/**
 * Full refresh pipeline. Resolves when complete, rejects on hard error.
 */
export async function runRefresh() {
  if (refreshInProgress) {
    console.log('[dvp:scheduler] Refresh already in progress — skipping.');
    return;
  }

  refreshInProgress = true;
  setStatus('fetching');
  console.log('[dvp:scheduler] Starting DVP refresh…');

  try {
    // 1. Player directory (name, teamId, teamAbbr)
    console.log('[dvp:scheduler] Fetching player directory…');
    const players = await fetchPlayers();
    setPlayers(players);

    // 2. Player positions (playerId → G/F/C)
    console.log('[dvp:scheduler] Fetching player positions…');
    let positions = {};
    try {
      positions = await fetchPlayerPositions();
    } catch (e) {
      console.warn('[dvp:scheduler] Position fetch failed, using defaults:', e.message);
    }

    // 3. Game logs — last 25 games for balanced recency + sample size
    console.log('[dvp:scheduler] Fetching player game logs (last 25 games)…');
    const logs = await fetchPlayerGameLogs(undefined, 25);
    setPlayerLogs(logs);

    // 4. Team lookup from logs
    const teams = buildTeamLookup(logs);
    setTeams(teams);

    // 5. Player season averages
    console.log('[dvp:scheduler] Computing player averages…');
    const playerAverages = buildPlayerAverages(logs);

    // 6. DVP rankings
    console.log('[dvp:scheduler] Computing DVP rankings…');
    const dvpRankings = buildDvpRankings(logs, players, positions);
    setDvpRankings(dvpRankings);

    // 7. Today's games + betting angles
    console.log('[dvp:scheduler] Fetching today\'s slate…');
    let todayGames = [];
    try {
      todayGames = await fetchTodayGames();
    } catch (e) {
      console.warn('[dvp:scheduler] Today\'s slate fetch failed:', e.message);
    }

    const angles = buildAngles(todayGames, playerAverages, dvpRankings, positions);
    setAngles(angles);

    markRefreshed();
    setStatus('ready');
    persist();

    const store = getStore();
    console.log(
      `[dvp:scheduler] Refresh complete — ` +
      `${Object.keys(players).length} players, ` +
      `${logs.length} game logs, ` +
      `${angles.length} angles, ` +
      `${todayGames.length} games today.`
    );
  } catch (err) {
    console.error('[dvp:scheduler] Refresh failed:', err.message);
    setStatus('error', err.message);
  } finally {
    refreshInProgress = false;
  }
}

/**
 * Initialise: hydrate from disk cache, then refresh if stale.
 * Called once at server startup.
 */
export async function init() {
  const warm = hydrate();

  if (!warm || isStale()) {
    console.log('[dvp:scheduler] Cache cold or stale — triggering refresh…');
    // Don't await — let server boot immediately, refresh in background
    runRefresh().catch(e => console.error('[dvp:scheduler] Background refresh error:', e));
  } else {
    console.log('[dvp:scheduler] Cache warm — skipping startup refresh.');
  }

  // Schedule daily refresh at 09:00 ET (14:00 UTC)
  // Covers: night games from previous day are all final, day games haven't started
  cron.schedule('0 14 * * *', () => {
    console.log('[dvp:scheduler] Cron triggered daily refresh.');
    runRefresh().catch(e => console.error('[dvp:scheduler] Cron refresh error:', e));
  }, { timezone: 'America/New_York' });

  // Also refresh at 18:00 ET to capture afternoon game results before primetime
  cron.schedule('0 18 * * *', () => {
    console.log('[dvp:scheduler] Cron triggered afternoon refresh.');
    runRefresh().catch(e => console.error('[dvp:scheduler] Cron afternoon refresh error:', e));
  }, { timezone: 'America/New_York' });

  console.log('[dvp:scheduler] Cron jobs scheduled (09:00 + 13:00 ET daily).');
}
