/**
 * DVP Store — in-memory data store with JSON file persistence.
 * Holds player game logs, DVP rankings, and today's betting angles.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../data');
const CACHE_FILE = path.join(DATA_DIR, 'dvp-cache.json');

const state = {
  playerLogs: [],        // Raw player game log entries
  players: {},           // playerId → { name, position, teamId }
  teams: {},             // teamId → { name, abbr, id }
  dvpRankings: {},       // position → [ { teamId, teamName, avgFptsAllowed, rank, sample } ]
  angles: [],            // Today's top betting angles
  lastRefreshed: null,
  status: 'idle',        // idle | fetching | ready | error
  error: null,
};

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

export function getStore() {
  return state;
}

export function setStatus(s, err = null) {
  state.status = s;
  state.error = err;
}

export function setPlayers(players) {
  state.players = players;
}

export function setTeams(teams) {
  state.teams = teams;
}

export function setPlayerLogs(logs) {
  state.playerLogs = logs;
}

export function setDvpRankings(rankings) {
  state.dvpRankings = rankings;
}

export function setAngles(angles) {
  state.angles = angles;
}

export function markRefreshed() {
  state.lastRefreshed = new Date().toISOString();
}

/** Persist current state to disk for restart resilience. */
export function persist() {
  ensureDataDir();
  const payload = {
    players: state.players,
    teams: state.teams,
    dvpRankings: state.dvpRankings,
    angles: state.angles,
    lastRefreshed: state.lastRefreshed,
  };
  fs.writeFileSync(CACHE_FILE, JSON.stringify(payload, null, 2));
}

/** Load previously persisted state on startup. Returns true if cache was warm. */
export function hydrate() {
  if (!fs.existsSync(CACHE_FILE)) return false;
  try {
    const raw = fs.readFileSync(CACHE_FILE, 'utf8');
    const data = JSON.parse(raw);
    Object.assign(state, data);
    state.status = 'ready';
    console.log('[dvp:store] Hydrated from cache — last refreshed:', state.lastRefreshed);
    return true;
  } catch (e) {
    console.warn('[dvp:store] Cache hydration failed:', e.message);
    return false;
  }
}

/** Returns true if the cache is stale (older than maxAgeMs). */
export function isStale(maxAgeMs = 23 * 60 * 60 * 1000) {
  if (!state.lastRefreshed) return true;
  return Date.now() - new Date(state.lastRefreshed).getTime() > maxAgeMs;
}
