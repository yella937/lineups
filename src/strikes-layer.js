/**
 * Strike zones layer — renders strike markers, blast rings, and phase labels.
 */

/* global Cesium */

export class StrikesLayer {
  constructor(viewer) {
    this.viewer   = viewer
    this.entities = []
    this.visible  = true
  }

  load(strikeEvents) {
    this.clear()
    const { zones, strikes, phases } = strikeEvents

    // ── Zone boundary rings ──────────────────────────────────────────────
    for (const zone of zones) {
      const ring = this.viewer.entities.add({
        id:       `zone-ring-${zone.name}`,
        position: Cesium.Cartesian3.fromDegrees(zone.lon, zone.lat, 0),
        ellipse: {
          semiMajorAxis: zone.radiusKm * 1000,
          semiMinorAxis: zone.radiusKm * 1000,
          material:      Cesium.Color.fromCssColorString('#ef5350').withAlpha(0.07),
          outline:       true,
          outlineColor:  Cesium.Color.fromCssColorString('#ef5350').withAlpha(0.6),
          outlineWidth:  1,
          height:        0,
          show:          this.visible,
        },
      })

      const label = this.viewer.entities.add({
        id:       `zone-label-${zone.name}`,
        position: Cesium.Cartesian3.fromDegrees(zone.lon, zone.lat + 0.12, 0),
        label: {
          text:         zone.name,
          font:         '10px "JetBrains Mono", monospace',
          fillColor:    Cesium.Color.fromCssColorString('#ef9a9a'),
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 2,
          style:        Cesium.LabelStyle.FILL_AND_OUTLINE,
          verticalOrigin:   Cesium.VerticalOrigin.BOTTOM,
          horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
          pixelOffset:  new Cesium.Cartesian2(0, -8),
          scaleByDistance: new Cesium.NearFarScalar(5e5, 1.0, 4e6, 0.0),
          show:         this.visible,
        },
      })

      this.entities.push(ring, label)
    }

    // ── Strike markers ───────────────────────────────────────────────────
    for (const strike of strikes) {
      const marker = this.viewer.entities.add({
        id:       `strike-${strike.id}`,
        position: Cesium.Cartesian3.fromDegrees(strike.lon, strike.lat, 5000),
        point: {
          pixelSize:    12,
          color:        Cesium.Color.fromCssColorString('#ef5350'),
          outlineColor: Cesium.Color.fromCssColorString('#ffcdd2'),
          outlineWidth: 2,
          scaleByDistance: new Cesium.NearFarScalar(5e5, 1.5, 4e6, 0.8),
          show:         this.visible,
        },
        label: {
          text:         `${strike.label}\n${strike.time.slice(11, 16)} UTC`,
          font:         '9px "JetBrains Mono", monospace',
          fillColor:    Cesium.Color.fromCssColorString('#ffcdd2'),
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 2,
          style:        Cesium.LabelStyle.FILL_AND_OUTLINE,
          pixelOffset:  new Cesium.Cartesian2(14, 0),
          scaleByDistance: new Cesium.NearFarScalar(5e5, 1.0, 3e6, 0.0),
          show:         this.visible,
        },
        properties: { isStrike: true, strike },
      })
      this.entities.push(marker)
    }
  }

  /**
   * Trigger a visual pulse for a strike (call when timeline crosses strike time).
   */
  pulseStrike(strikeId) {
    const entity = this.viewer.entities.getById(`strike-${strikeId}`)
    if (!entity) return

    // Animate point size
    let frame = 0
    const orig = 12
    const anim = setInterval(() => {
      frame++
      const scale = 1 + Math.sin(frame * 0.4) * 0.8
      entity.point.pixelSize = orig * scale
      if (frame > 40) {
        entity.point.pixelSize = orig
        clearInterval(anim)
      }
    }, 30)
  }

  setVisible(v) {
    this.visible = v
    for (const e of this.entities) {
      if (e.show !== undefined) e.show = v
      if (e.point)   e.point.show   = v
      if (e.ellipse) e.ellipse.show = v
      if (e.label)   e.label.show   = v
    }
  }

  clear() {
    for (const e of this.entities) this.viewer.entities.remove(e)
    this.entities = []
  }
}
