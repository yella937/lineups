/**
 * Globe setup — CesiumJS viewer configuration.
 */

/* global Cesium */

export function createViewer() {
  // Use default Bing imagery (no token needed for basic use)
  // For production use set Cesium.Ion.defaultAccessToken
  const viewer = new Cesium.Viewer('cesiumContainer', {
    imageryProvider: new Cesium.IonImageryProvider({ assetId: 2 }),
    terrainProvider: new Cesium.EllipsoidTerrainProvider(),
    animation:       false,
    timeline:        false,
    baseLayerPicker: false,
    geocoder:        false,
    homeButton:      false,
    sceneModePicker: false,
    navigationHelpButton: false,
    infoBox:         false,
    selectionIndicator: false,
    fullscreenButton: false,
    creditContainer: document.createElement('div'), // hide credit
  })

  // Dark atmosphere / night sky
  viewer.scene.skyAtmosphere.show     = true
  viewer.scene.globe.enableLighting   = true
  viewer.scene.moon                   = new Cesium.Moon()
  viewer.scene.sun                    = new Cesium.Sun()

  // Dark base layer
  viewer.scene.backgroundColor = Cesium.Color.fromCssColorString('#060a12')

  // Camera start: centred on Middle East
  viewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(51.0, 34.0, 5_000_000),
    orientation: {
      heading: 0,
      pitch:   Cesium.Math.toRadians(-60),
      roll:    0,
    },
  })

  return viewer
}

/**
 * Animate camera to look down at a Cartesian3 position.
 */
export function flyTo(viewer, lon, lat, altKm = 800_000) {
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(lon, lat, altKm),
    duration: 2.0,
    orientation: {
      heading: 0,
      pitch: Cesium.Math.toRadians(-55),
      roll: 0,
    },
  })
}
