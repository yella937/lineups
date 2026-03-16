/**
 * Orbital layer — renders satellite ground tracks, position dots,
 * and sensor footprints on the Cesium globe.
 *
 * Each satellite gets:
 *   - An animated position dot (CZML / entity)
 *   - Ground track polyline (past = solid, future = dashed)
 *   - Sensor footprint ellipse (when overhead a strike zone)
 *   - Label with name + operator
 */

/* global Cesium */

const TRACK_HISTORY_SEC  = 600   // 10 min of past track visible
const TRACK_FUTURE_SEC   = 600   // 10 min of future track
const FOOTPRINT_RADIUS_M = 60_000  // ~60 km sensor swath half-width (approximate)

export class OrbitalLayer {
  constructor(viewer) {
    this.viewer    = viewer
    this.entities  = new Map()   // satName → { dot, trackPast, trackFuture, footprint, label }
    this.visible   = true
    this.footprintsVisible = true
    this.labelsVisible     = true
  }

  /**
   * Load collectors data from the API and build entities.
   * @param {Array} collectors — from /api/collectors
   */
  loadCollectors(collectors) {
    this.clear()

    for (const col of collectors) {
      if (!col.groundTrack || col.groundTrack.length < 2) continue
      this._buildSatelliteEntities(col)
    }
  }

  _buildSatelliteEntities(col) {
    const { name, operator, type, color, groundTrack, passes, classification } = col
    const cesiumColor = Cesium.Color.fromCssColorString(color || '#4fc3f7')
    const isDashed    = (classification === 'classified-approx')

    // ── Animated position dot ────────────────────────────────────────────
    const positionProp = new Cesium.SampledPositionProperty()
    const times        = []
    const positions    = []

    for (const pt of groundTrack) {
      const jd = Cesium.JulianDate.fromDate(new Date(pt.time))
      const pos = Cesium.Cartesian3.fromDegrees(pt.lon, pt.lat, pt.alt * 1000)
      positionProp.addSample(jd, pos)
      times.push(jd)
      positions.push(pos)
    }

    const dot = this.viewer.entities.add({
      id:       `sat-dot-${name}`,
      name,
      position: positionProp,
      point: {
        pixelSize:         classification === 'classified-approx' ? 6 : 8,
        color:             cesiumColor,
        outlineColor:      Cesium.Color.WHITE,
        outlineWidth:      1,
        scaleByDistance:   new Cesium.NearFarScalar(1e6, 1.5, 6e6, 0.6),
        show:              this.visible,
      },
      label: {
        text:              name.length > 16 ? name.split(' ')[0] : name,
        font:              '10px "JetBrains Mono", monospace',
        fillColor:         cesiumColor,
        outlineColor:      Cesium.Color.BLACK,
        outlineWidth:      2,
        style:             Cesium.LabelStyle.FILL_AND_OUTLINE,
        pixelOffset:       new Cesium.Cartesian2(12, -4),
        scaleByDistance:   new Cesium.NearFarScalar(1e6, 1.0, 5e6, 0.0),
        show:              this.visible && this.labelsVisible,
      },
      // Store metadata for click handler
      properties: { satName: name, operator, type, classification, color },
    })

    // ── Ground track polyline ────────────────────────────────────────────
    // We build a single polyline with all positions; the timeline controller
    // trims it by updating the positions array each frame — but for simplicity
    // we render the full track in a faded style + let Cesium time drive the dot.
    const trackPositions = groundTrack.map(pt =>
      Cesium.Cartesian3.fromDegrees(pt.lon, pt.lat, pt.alt * 1000))

    const track = this.viewer.entities.add({
      id:       `sat-track-${name}`,
      polyline: {
        positions:    trackPositions,
        width:        isDashed ? 1 : 1.5,
        material:     isDashed
          ? new Cesium.PolylineDashMaterialProperty({
              color:     cesiumColor.withAlpha(0.4),
              dashLength: 16,
            })
          : new Cesium.ColorMaterialProperty(cesiumColor.withAlpha(0.35)),
        clampToGround: false,
        show:         this.visible,
      },
    })

    // ── Pass footprint ellipses ──────────────────────────────────────────
    const footprintEntities = []
    if (passes) {
      for (const pass of passes) {
        if (!pass.groundTrack || pass.groundTrack.length === 0) continue
        const peak = pass.peak || pass.groundTrack[Math.floor(pass.groundTrack.length / 2)]
        if (!peak) continue

        const peakTime = new Date(pass.peak || peak.time)
        const peakPt   = pass.groundTrack.find(p => Math.abs(new Date(p.time) - peakTime) < 60000)
                      || pass.groundTrack[Math.floor(pass.groundTrack.length / 2)]

        const fp = this.viewer.entities.add({
          id:       `sat-fp-${name}-${pass.rise}`,
          position: Cesium.Cartesian3.fromDegrees(peakPt.lon, peakPt.lat, 0),
          ellipse: {
            semiMajorAxis: FOOTPRINT_RADIUS_M,
            semiMinorAxis: FOOTPRINT_RADIUS_M * 0.6,
            material:      cesiumColor.withAlpha(0.08),
            outline:       true,
            outlineColor:  cesiumColor.withAlpha(0.5),
            outlineWidth:  1,
            height:        0,
            show:          this.visible && this.footprintsVisible,
          },
        })
        footprintEntities.push(fp)
      }
    }

    this.entities.set(name, { dot, track, footprints: footprintEntities })
  }

  setVisible(v) {
    this.visible = v
    for (const { dot, track, footprints } of this.entities.values()) {
      dot.show   = v
      track.show = v
      for (const fp of footprints) fp.show = v && this.footprintsVisible
    }
  }

  setFootprintsVisible(v) {
    this.footprintsVisible = v
    for (const { footprints } of this.entities.values()) {
      for (const fp of footprints) fp.show = this.visible && v
    }
  }

  setLabelsVisible(v) {
    this.labelsVisible = v
    for (const { dot } of this.entities.values()) {
      if (dot.label) dot.label.show = this.visible && v
    }
  }

  clear() {
    for (const { dot, track, footprints } of this.entities.values()) {
      this.viewer.entities.remove(dot)
      this.viewer.entities.remove(track)
      for (const fp of footprints) this.viewer.entities.remove(fp)
    }
    this.entities.clear()
  }
}
