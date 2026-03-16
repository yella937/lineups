/**
 * LINEUPS API server
 * Serves satellite catalog, TLEs, and precomputed pass data.
 */

import express     from 'express'
import { fileURLToPath } from 'url'
import path        from 'path'
import { fetchTLEsByNoradId, parseTLEText, TRACKED_NORAD_IDS, CLASSIFIED_APPROX_TLES } from './tle-fetcher.js'
import { findCollectors, computeGroundTrack } from './passes.js'
import { SATELLITE_CATALOG } from './catalog.js'
import { STRIKE_EVENTS }     from './strikes.js'
import dvpRoutes             from './dvp/routes.js'
import { init as dvpInit }   from './dvp/scheduler.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
app.use(express.json())

// In-memory TLE cache (refreshed on server start + every 6 hours)
let tleCache = {}
let lastFetch = null
const CACHE_TTL_MS = 6 * 60 * 60 * 1000

async function refreshTLEs() {
  console.log('[server] Fetching TLEs from Celestrak...')
  try {
    const fetched = await fetchTLEsByNoradId(TRACKED_NORAD_IDS)
    for (const tle of fetched) {
      tleCache[tle.name.trim()] = tle
    }
    // Inject classified approximations
    for (const tle of CLASSIFIED_APPROX_TLES) {
      tleCache[tle.name] = tle
    }
    lastFetch = new Date()
    console.log(`[server] TLE cache loaded: ${Object.keys(tleCache).length} satellites`)
  } catch (err) {
    console.error('[server] TLE refresh failed:', err.message)
    // Still inject classified approx even if Celestrak fails
    for (const tle of CLASSIFIED_APPROX_TLES) {
      tleCache[tle.name] = tle
    }
  }
}

// ── DVP Routes ───────────────────────────────────────────────────────────────
app.use('/api/dvp', dvpRoutes)

// ── Routes ──────────────────────────────────────────────────────────────────

/** Satellite catalog — metadata + classification */
app.get('/api/catalog', (req, res) => {
  res.json(SATELLITE_CATALOG)
})

/** Strike events — zones, timestamps, phases */
app.get('/api/strikes', (req, res) => {
  res.json(STRIKE_EVENTS)
})

/** All cached TLEs */
app.get('/api/tles', async (req, res) => {
  if (!lastFetch || Date.now() - lastFetch > CACHE_TTL_MS) await refreshTLEs()
  res.json(Object.values(tleCache))
})

/**
 * Compute collectors — satellites that passed over strike zones in window.
 * Query params:
 *   start  ISO timestamp (default: 12h before first strike)
 *   end    ISO timestamp (default: 12h after last strike)
 *   radius km radius around strike center to count as overhead
 */
app.get('/api/collectors', async (req, res) => {
  if (!lastFetch || Date.now() - lastFetch > CACHE_TTL_MS) await refreshTLEs()

  // Default window: 12h before first strike to 12h after last
  const firstStrike = new Date(Math.min(...STRIKE_EVENTS.strikes.map(s => new Date(s.time))))
  const lastStrike  = new Date(Math.max(...STRIKE_EVENTS.strikes.map(s => new Date(s.time))))
  const start = req.query.start ? new Date(req.query.start) : new Date(firstStrike.getTime() - 12 * 3600 * 1000)
  const end   = req.query.end   ? new Date(req.query.end)   : new Date(lastStrike.getTime()  + 12 * 3600 * 1000)

  const satsWithTLE = SATELLITE_CATALOG
    .map(s => {
      // Celestrak names are uppercase; catalog.tleName matches that casing.
      // Classified approx TLEs are keyed by catalog.name exactly.
      const tle = tleCache[s.tleName] || tleCache[s.name]
      return tle ? { ...s, tle1: tle.tle1, tle2: tle.tle2 } : null
    })
    .filter(Boolean)
    .filter(s => s.tle1 && s.tle2)

  const collectors = findCollectors(satsWithTLE, STRIKE_EVENTS.zones, start, end)
  res.json({ window: { start, end }, collectors })
})

/**
 * Ground track for a specific satellite over a time window.
 * Query params: name, start, end, step (seconds)
 */
app.get('/api/track', async (req, res) => {
  if (!lastFetch || Date.now() - lastFetch > CACHE_TTL_MS) await refreshTLEs()

  const { name, start, end, step = 60 } = req.query
  if (!name || !start || !end) return res.status(400).json({ error: 'name, start, end required' })

  const tle = tleCache[name]
  if (!tle) return res.status(404).json({ error: `TLE not found for: ${name}` })

  const track = computeGroundTrack(tle.tle1, tle.tle2, new Date(start), new Date(end), Number(step))
  res.json({ name, track })
})

/** Health / TLE cache status */
app.get('/api/status', (req, res) => {
  res.json({
    tleCount: Object.keys(tleCache).length,
    lastFetch,
    uptime: process.uptime(),
  })
})

// ── Boot ────────────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3001
app.listen(PORT, async () => {
  console.log(`[server] Listening on http://localhost:${PORT}`)
  await refreshTLEs()
  dvpInit()  // Boot DVP pipeline (hydrates from disk, refreshes if stale)
})

// Refresh every 6 hours
setInterval(refreshTLEs, CACHE_TTL_MS)
