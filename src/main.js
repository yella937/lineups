/**
 * LINEUPS — main entry point.
 * Bootstraps the globe, fetches data, wires up the timeline and layers.
 */

/* global Cesium */

import { createViewer }  from './globe.js'
import { OrbitalLayer }  from './orbital.js'
import { StrikesLayer }  from './strikes-layer.js'
import { Timeline }      from './timeline.js'
import { buildLegend }   from './legend.js'

// ── Loading screen ───────────────────────────────────────────────────────────
const loadingEl = (() => {
  const el = document.createElement('div')
  el.id = 'loading'
  el.innerHTML = `
    <div class="logo">LINEUPS</div>
    <div class="spinner"></div>
    <div class="status" id="load-status">Initialising globe...</div>
  `
  document.body.appendChild(el)
  return el
})()

function setStatus(msg) {
  const s = document.getElementById('load-status')
  if (s) s.textContent = msg
}

async function fetchJSON(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url} → ${res.status}`)
  return res.json()
}

// ── Main bootstrap ───────────────────────────────────────────────────────────
async function main() {
  // 1. Create Cesium viewer
  setStatus('Initialising globe...')
  const viewer = createViewer()

  // 2. Fetch data from API
  setStatus('Fetching strike events...')
  let strikeEvents, collectorsData

  try {
    strikeEvents   = await fetchJSON('/api/strikes')
    setStatus('Computing satellite passes...')
    collectorsData = await fetchJSON('/api/collectors')
  } catch (err) {
    setStatus(`⚠ API unavailable — using demo mode (${err.message})`)
    await new Promise(r => setTimeout(r, 1500))
    strikeEvents   = await fetchJSON('/api/strikes').catch(() => DEMO_STRIKES)
    collectorsData = { collectors: [] }
  }

  const collectors = collectorsData.collectors || []

  // 3. Build layers
  setStatus('Building orbital layer...')
  const orbitalLayer = new OrbitalLayer(viewer)
  orbitalLayer.loadCollectors(collectors)

  setStatus('Building strike zones...')
  const strikesLayer = new StrikesLayer(viewer)
  strikesLayer.load(strikeEvents)

  // 4. Build legend
  buildLegend(collectors)

  // 5. Wire timeline
  setStatus('Wiring timeline...')
  const timeline = new Timeline(viewer, strikeEvents, (time, frac, strike) => {
    if (strike) {
      strikesLayer.pulseStrike(strike.id)
    }
    // Update satellite info card if a satellite is selected
    updateSelectedSatInfo(viewer, time)
  })

  // 6. Layer toggle checkboxes
  document.getElementById('layer-orbital').addEventListener('change', e => {
    orbitalLayer.setVisible(e.target.checked)
  })
  document.getElementById('layer-strikes').addEventListener('change', e => {
    strikesLayer.setVisible(e.target.checked)
  })
  document.getElementById('layer-footprints').addEventListener('change', e => {
    orbitalLayer.setFootprintsVisible(e.target.checked)
  })
  document.getElementById('layer-labels').addEventListener('change', e => {
    orbitalLayer.setLabelsVisible(e.target.checked)
  })

  // 7. Satellite click → info card
  const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas)
  handler.setInputAction(movement => {
    const picked = viewer.scene.pick(movement.position)
    if (Cesium.defined(picked) && Cesium.defined(picked.id)) {
      const entity = picked.id
      const props  = entity.properties
      if (props && Cesium.defined(props.satName)) {
        showSatInfo({
          name:           props.satName.getValue(),
          operator:       props.operator.getValue(),
          type:           props.type.getValue(),
          classification: props.classification.getValue(),
        }, timeline.getCurrentTime())
      }
    } else {
      hideSatInfo()
    }
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK)

  // 8. Dismiss loading screen
  setStatus('Ready.')
  await new Promise(r => setTimeout(r, 400))
  loadingEl.classList.add('fade')
  setTimeout(() => loadingEl.remove(), 700)

  // Auto-play after short delay
  setTimeout(() => timeline.togglePlay(), 800)

  console.log(`[lineups] Loaded ${collectors.length} satellites, ${strikeEvents.strikes.length} strike events`)
}

// ── Satellite info card ──────────────────────────────────────────────────────
function showSatInfo(sat, time) {
  const card = document.getElementById('satellite-info')
  card.classList.remove('hidden')
  document.getElementById('sat-name').textContent     = sat.name
  document.getElementById('sat-operator').textContent  = `Operator: ${sat.operator}`
  document.getElementById('sat-type').textContent      = `Sensor: ${sat.type}`
  document.getElementById('sat-alt').textContent       = `Orbit: LEO/SSO`
  document.getElementById('sat-phase').textContent     =
    sat.classification === 'classified-approx'
      ? '⚠ Approx orbit — classified platform'
      : 'Public TLE — Celestrak'
}

function hideSatInfo() {
  document.getElementById('satellite-info').classList.add('hidden')
}

function updateSelectedSatInfo(viewer, time) {
  // Nothing to do if card is hidden
  if (document.getElementById('satellite-info').classList.contains('hidden')) return
}

// ── Fallback demo data (if server unavailable) ───────────────────────────────
const DEMO_STRIKES = {
  event: 'October 2024 Israeli strikes on Iran',
  zones: [
    { name: 'Parchin Military Complex', lat: 35.5217, lon: 51.7686, radiusKm: 10, type: 'military-industrial' },
    { name: 'Ilam Province — radar',    lat: 33.6374, lon: 46.4227, radiusKm: 5,  type: 'military-radar' },
    { name: 'Khuzestan — radar',        lat: 31.3183, lon: 48.6706, radiusKm: 5,  type: 'military-radar' },
    { name: 'Tehran — S-300 battery',   lat: 35.7219, lon: 51.3347, radiusKm: 8,  type: 'air-defense' },
  ],
  strikes: [
    { id: 'S1', zone: 'Parchin Military Complex', lat: 35.5217, lon: 51.7686, time: '2024-10-26T01:30:00Z', phase: 'STRIKE', label: 'Strike Package Alpha' },
    { id: 'S2', zone: 'Ilam Province — radar',    lat: 33.6374, lon: 46.4227, time: '2024-10-26T01:45:00Z', phase: 'STRIKE', label: 'Radar suppression' },
    { id: 'S3', zone: 'Khuzestan — radar',        lat: 31.3183, lon: 48.6706, time: '2024-10-26T02:00:00Z', phase: 'STRIKE', label: 'Radar suppression' },
    { id: 'S4', zone: 'Tehran — S-300 battery',   lat: 35.7219, lon: 51.3347, time: '2024-10-26T02:15:00Z', phase: 'STRIKE', label: 'Air defense degradation' },
  ],
  replayWindow: {
    start: '2024-10-25T13:30:00Z',
    end:   '2024-10-26T14:15:00Z',
  },
  phases: [
    { label: 'PRE-STRIKE COLLECTION', start: '2024-10-25T13:30:00Z', end: '2024-10-26T01:30:00Z', color: '#fff176' },
    { label: 'STRIKE WINDOW',         start: '2024-10-26T01:30:00Z', end: '2024-10-26T02:30:00Z', color: '#ef5350' },
    { label: 'BDA COLLECTION',        start: '2024-10-26T02:30:00Z', end: '2024-10-26T14:15:00Z', color: '#4fc3f7' },
  ],
}

main().catch(err => {
  console.error('[lineups] Fatal:', err)
  const s = document.getElementById('load-status')
  if (s) s.textContent = `Fatal error: ${err.message}`
})
