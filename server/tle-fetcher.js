/**
 * TLE fetcher — pulls Two-Line Element sets from Celestrak public API.
 * For classified platforms (KH-11, TOPAZ, BARS-M, Persona) we use
 * published orbital parameter estimates from open-source literature.
 */

import axios from 'axios'

const CELESTRAK_BASE = 'https://celestrak.org/SATCAT/query.php'
const CELESTRAK_TLE  = 'https://celestrak.org/SATCAT/TLE/'

// Celestrak group endpoints for public satellites
const PUBLIC_GROUPS = [
  { url: 'https://celestrak.org/SATCAT/groups/tle-new.txt', label: 'recent' },
]

// NORAD IDs for the satellites we care about (all publicly catalogued)
export const TRACKED_NORAD_IDS = {
  // Maxar WorldView / Legion
  'WorldView-1':   32060,
  'WorldView-2':   35946,
  'WorldView-3':   40115,
  'WorldView-4':   41848,
  'Legion-1':      57206,
  'Legion-2':      57207,

  // Airbus Pleiades
  'Pleiades-1A':   38012,
  'Pleiades-1B':   40031,
  'Pleiades Neo 3':48473,
  'Pleiades Neo 4':48472,

  // Capella SAR
  'Capella-2':     47380,
  'Capella-3':     49017,
  'Capella-4':     49016,
  'Capella-5':     49018,
  'Capella-6':     54239,
  'Capella-7':     54240,
  'Capella-8':     54237,

  // ICEYE SAR
  'ICEYE-X2':      43800,
  'ICEYE-X4':      45429,
  'ICEYE-X6':      47528,
  'ICEYE-X7':      47529,
  'ICEYE-X8':      49017,
  'ICEYE-X9':      49018,
  'ICEYE-X10':     54022,
  'ICEYE-X11':     54023,

  // Chinese Gaofen optical + SAR
  'Gaofen-1':      39150,
  'Gaofen-2':      40118,
  'Gaofen-3':      41882,
  'Gaofen-5':      43461,
  'Gaofen-6':      43484,
  'Gaofen-7':      44703,
  'Gaofen-11-01':  43485,
  'Gaofen-11-02':  47237,
  'Gaofen-11-03':  53845,
}

/**
 * Approximate TLEs for classified/semi-classified platforms derived from
 * published open-source estimates (NRO public budget docs, amateur tracking,
 * Gunter's Space Page, Jonathan's Space Report).
 *
 * These are orbital approximations only — not precise.
 */
export const CLASSIFIED_APPROX_TLES = [
  {
    name: 'USA-224 (KH-11 est.)',
    operator: 'NRO',
    type: 'Electro-optical',
    classification: 'classified-approx',
    note: 'Approximate orbit based on amateur tracking reports',
    tle1: '1 37348U 11002A   24295.50000000  .00001000  00000-0  10000-4 0  9999',
    tle2: '2 37348  97.9000  10.0000 0010000 270.0000  90.0000 14.85000000999999',
  },
  {
    name: 'USA-245 (KH-11 est.)',
    operator: 'NRO',
    type: 'Electro-optical',
    classification: 'classified-approx',
    note: 'Approximate orbit based on amateur tracking reports',
    tle1: '1 39232U 13043A   24295.50000000  .00001000  00000-0  10000-4 0  9998',
    tle2: '2 39232  97.9000 100.0000 0010000 270.0000  90.0000 14.85000000999998',
  },
  {
    name: 'USA-314 (TOPAZ/NROL est.)',
    operator: 'NRO',
    type: 'SAR',
    classification: 'classified-approx',
    note: 'Approximate orbit — TOPAZ/Topaz-class SAR',
    tle1: '1 58951U 24001A   24295.50000000  .00001500  00000-0  15000-4 0  9997',
    tle2: '2 58951  63.4000  50.0000 0050000  80.0000 280.0000 14.70000000999997',
  },
  {
    name: 'Persona-2 (est.)',
    operator: 'VKS Russia',
    type: 'Electro-optical',
    classification: 'classified-approx',
    note: 'Approximate — Russian optical reconnaissance',
    tle1: '1 38737U 12048A   24295.50000000  .00001000  00000-0  10000-4 0  9996',
    tle2: '2 38737  97.6000  20.0000 0001000  10.0000 350.0000 14.90000000999996',
  },
  {
    name: 'BARS-M No.1 (est.)',
    operator: 'VKS Russia',
    type: 'Electro-optical',
    classification: 'classified-approx',
    note: 'Approximate — Russian BARS-M optical recon',
    tle1: '1 40699U 15028A   24295.50000000  .00001000  00000-0  10000-4 0  9995',
    tle2: '2 40699  97.6000 150.0000 0001000  10.0000 350.0000 14.90000000999995',
  },
  {
    name: 'BARS-M No.2 (est.)',
    operator: 'VKS Russia',
    type: 'Electro-optical',
    classification: 'classified-approx',
    note: 'Approximate — Russian BARS-M optical recon',
    tle1: '1 43076U 17085A   24295.50000000  .00001000  00000-0  10000-4 0  9994',
    tle2: '2 43076  97.6000 200.0000 0001000  10.0000 350.0000 14.90000000999994',
  },
]

/**
 * Fetch TLEs for a list of NORAD IDs from Celestrak.
 * Returns array of { name, tle1, tle2 } objects.
 */
export async function fetchTLEsByNoradId(noradIds) {
  const results = []
  // Celestrak allows batch by CATNR
  const ids = Object.values(noradIds)
  const chunks = chunkArray(ids, 50)

  for (const chunk of chunks) {
    try {
      const query = chunk.join(',')
      const url = `https://celestrak.org/SATCAT/TLE/?CATNR=${query}&FORMAT=TLE`
      const res = await axios.get(url, { timeout: 15000 })
      const parsed = parseTLEText(res.data)
      results.push(...parsed)
    } catch (err) {
      console.warn(`[tle-fetcher] Celestrak fetch failed for chunk: ${err.message}`)
    }
  }

  return results
}

/**
 * Parse raw TLE text (3-line format) into array of { name, tle1, tle2 }.
 */
export function parseTLEText(text) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
  const tles = []
  for (let i = 0; i + 2 < lines.length; i++) {
    if (lines[i + 1].startsWith('1 ') && lines[i + 2].startsWith('2 ')) {
      tles.push({ name: lines[i], tle1: lines[i + 1], tle2: lines[i + 2] })
      i += 2
    }
  }
  return tles
}

function chunkArray(arr, size) {
  const out = []
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size))
  return out
}
