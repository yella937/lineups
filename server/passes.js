/**
 * Pass computation engine.
 * Uses satellite.js to propagate TLEs and find windows when a satellite
 * is above the horizon (elev > threshold) for given ground coordinates.
 */

import * as satellite from 'satellite.js'

const DEG2RAD = Math.PI / 180
const RAD2DEG = 180 / Math.PI

/**
 * Compute all passes of a satellite over a ground point within a time window.
 *
 * @param {string} tle1
 * @param {string} tle2
 * @param {number} lat  - degrees
 * @param {number} lon  - degrees
 * @param {Date}   startTime
 * @param {Date}   endTime
 * @param {number} minElevDeg - minimum elevation to count as a pass (default 10°)
 * @param {number} stepSec    - propagation step in seconds (default 30)
 * @returns {Array} passes — each pass is { rise, peak, set, maxElev, groundTrack }
 */
export function computePasses(tle1, tle2, lat, lon, startTime, endTime, minElevDeg = 10, stepSec = 30) {
  const satrec = satellite.twoline2satrec(tle1, tle2)
  if (satrec.error) return []

  const observerGd = {
    latitude:  lat  * DEG2RAD,
    longitude: lon  * DEG2RAD,
    height:    0,      // km above sea level
  }

  const passes    = []
  let inPass      = false
  let passStart   = null
  let passPoints  = []
  let peakElev    = 0
  let peakTime    = null

  let t = new Date(startTime)

  while (t <= endTime) {
    const posVel = satellite.propagate(satrec, t)
    if (!posVel.position) { t = new Date(t.getTime() + stepSec * 1000); continue }

    const gmst    = satellite.gstime(t)
    const geodetic = satellite.eciToGeodetic(posVel.position, gmst)
    const lookAngles = satellite.ecfToLookAngles(observerGd, satellite.eciToEcf(posVel.position, gmst))
    const elevDeg = lookAngles.elevation * RAD2DEG
    const altKm   = geodetic.height

    const groundLat = geodetic.latitude  * RAD2DEG
    const groundLon = satellite.degreesLong(geodetic.longitude)

    if (elevDeg >= minElevDeg) {
      if (!inPass) {
        inPass    = true
        passStart = new Date(t)
        passPoints = []
        peakElev  = 0
      }
      passPoints.push({ time: new Date(t), lat: groundLat, lon: groundLon, alt: altKm, elev: elevDeg })
      if (elevDeg > peakElev) {
        peakElev = elevDeg
        peakTime = new Date(t)
      }
    } else if (inPass) {
      inPass = false
      passes.push({
        rise:        passStart,
        peak:        peakTime,
        set:         new Date(t),
        maxElevDeg:  peakElev,
        groundTrack: passPoints,
      })
      passPoints = []
    }

    t = new Date(t.getTime() + stepSec * 1000)
  }

  // Close any open pass at window end
  if (inPass && passPoints.length > 0) {
    passes.push({
      rise:        passStart,
      peak:        peakTime,
      set:         new Date(endTime),
      maxElevDeg:  peakElev,
      groundTrack: passPoints,
    })
  }

  return passes
}

/**
 * Compute a full ground track for a satellite over a time window,
 * regardless of pass geometry — used for orbital arc rendering.
 *
 * @returns {Array<{ time, lat, lon, alt }>}
 */
export function computeGroundTrack(tle1, tle2, startTime, endTime, stepSec = 30) {
  const satrec = satellite.twoline2satrec(tle1, tle2)
  if (satrec.error) return []

  const track = []
  let t = new Date(startTime)

  while (t <= endTime) {
    const posVel = satellite.propagate(satrec, t)
    if (posVel.position) {
      const gmst     = satellite.gstime(t)
      const geodetic = satellite.eciToGeodetic(posVel.position, gmst)
      track.push({
        time: new Date(t),
        lat:  geodetic.latitude  * RAD2DEG,
        lon:  satellite.degreesLong(geodetic.longitude),
        alt:  geodetic.height,
      })
    }
    t = new Date(t.getTime() + stepSec * 1000)
  }

  return track
}

/**
 * For a set of satellites, compute which ones were overhead (passes)
 * near any of the strike zones during the collection window.
 */
export function findCollectors(satellites, strikeZones, windowStartTime, windowEndTime, radiusKm = 500) {
  const collectors = []

  for (const sat of satellites) {
    const { tle1, tle2, name, operator, type, classification } = sat

    // Check passes over each strike zone; compute ground track once only if needed
    let groundTrack = null
    for (const zone of strikeZones) {
      const passes = computePasses(tle1, tle2, zone.lat, zone.lon, windowStartTime, windowEndTime, 5)
      if (passes.length > 0) {
        if (!groundTrack) groundTrack = computeGroundTrack(tle1, tle2, windowStartTime, windowEndTime)
        collectors.push({
          name,
          operator,
          type,
          classification,
          zone: zone.name,
          passes,
          groundTrack,
        })
      }
    }
  }

  return collectors
}
