/**
 * DVP Express routes.
 *
 * GET  /api/dvp/status           → cache status + last refresh time
 * GET  /api/dvp/rankings         → DVP rankings by position (all teams)
 * GET  /api/dvp/rankings/:pos    → DVP rankings for one position (G|F|C)
 * GET  /api/dvp/angles           → Today's top betting angles
 * GET  /api/dvp/player/:id       → Single player DVP matchup breakdown
 * GET  /api/dvp/team/:abbr       → All DVP metrics for a team (how they defend each pos)
 * POST /api/dvp/refresh          → Trigger manual refresh
 */

import { Router } from 'express';
import { getStore } from './store.js';
import { runRefresh } from './scheduler.js';
import { buildPlayerAverages, normalisePosition, POSITIONS } from './calculator.js';

const router = Router();

// ─── GET /api/dvp/status ─────────────────────────────────────────────────────

router.get('/status', (_req, res) => {
  const store = getStore();
  res.json({
    status: store.status,
    lastRefreshed: store.lastRefreshed,
    error: store.error,
    stats: {
      players: Object.keys(store.players).length,
      logs: store.playerLogs.length,
      angles: store.angles.length,
      rankings: Object.fromEntries(
        POSITIONS.map(p => [p, (store.dvpRankings[p] || []).length])
      ),
    },
  });
});

// ─── GET /api/dvp/rankings ───────────────────────────────────────────────────

router.get('/rankings', (_req, res) => {
  const { dvpRankings, status } = getStore();
  if (status === 'fetching') return res.status(202).json({ message: 'Refresh in progress' });
  res.json({ rankings: dvpRankings });
});

router.get('/rankings/:pos', (req, res) => {
  const pos = req.params.pos.toUpperCase();
  if (!POSITIONS.includes(pos)) {
    return res.status(400).json({ error: `Invalid position. Must be one of: ${POSITIONS.join(', ')}` });
  }
  const { dvpRankings } = getStore();
  res.json({ position: pos, rankings: dvpRankings[pos] || [] });
});

// ─── GET /api/dvp/angles ─────────────────────────────────────────────────────

router.get('/angles', (req, res) => {
  const { angles, status, lastRefreshed } = getStore();
  if (status === 'fetching') return res.status(202).json({ message: 'Refresh in progress' });

  const limit = Math.min(parseInt(req.query.limit) || 20, 30);
  const posFilter = req.query.pos ? req.query.pos.toUpperCase() : null;
  const tierFilter = req.query.tier ? req.query.tier.toUpperCase() : null;

  let results = [...angles];
  if (posFilter) results = results.filter(a => a.position === posFilter);
  if (tierFilter) results = results.filter(a => a.dvpTier === tierFilter);

  res.json({
    lastRefreshed,
    total: results.length,
    angles: results.slice(0, limit),
  });
});

// ─── GET /api/dvp/player/:id ─────────────────────────────────────────────────

router.get('/player/:id', (req, res) => {
  const playerId = parseInt(req.params.id);
  const { playerLogs, dvpRankings, players } = getStore();

  const player = players[playerId];
  if (!player) return res.status(404).json({ error: 'Player not found' });

  // Last 10 game logs for this player
  const logs = playerLogs
    .filter(l => l.PLAYER_ID === playerId)
    .slice(0, 10)
    .map(l => ({
      date: l.GAME_DATE,
      matchup: l.MATCHUP,
      opp: l.OPP_TEAM_ABBR,
      pts: l.PTS,
      reb: l.REB,
      ast: l.AST,
      stl: l.STL,
      blk: l.BLK,
      tov: l.TOV,
      min: l.MIN,
    }));

  // Angle if player has one today
  const angle = getStore().angles.find(a => a.playerId === playerId);

  res.json({ player, recentGames: logs, todayAngle: angle || null });
});

// ─── GET /api/dvp/team/:abbr ─────────────────────────────────────────────────

router.get('/team/:abbr', (req, res) => {
  const abbr = req.params.abbr.toUpperCase();
  const { dvpRankings } = getStore();

  const result = {};
  for (const pos of POSITIONS) {
    const entry = (dvpRankings[pos] || []).find(e => e.teamAbbr === abbr);
    result[pos] = entry || null;
  }

  res.json({ team: abbr, dvp: result });
});

// ─── POST /api/dvp/refresh ────────────────────────────────────────────────────

router.post('/refresh', async (_req, res) => {
  const { status } = getStore();
  if (status === 'fetching') {
    return res.status(409).json({ message: 'Refresh already in progress' });
  }

  // Kick off in background — respond immediately
  res.json({ message: 'Refresh started' });
  runRefresh().catch(e => console.error('[dvp:routes] Manual refresh error:', e));
});

export default router;
