/**
 * Timeline controller — drives the 4D replay.
 *
 * Manages:
 *   - Playback state (playing, speed, current time)
 *   - Cesium clock sync
 *   - UI scrubber + time label updates
 *   - Phase banner updates
 *   - Strike pulse triggers
 */

/* global Cesium */

export class Timeline {
  constructor(viewer, strikeEvents, onTimeUpdate) {
    this.viewer       = viewer
    this.strikeEvents = strikeEvents
    this.onTimeUpdate = onTimeUpdate

    this.startTime = new Date(strikeEvents.replayWindow.start)
    this.endTime   = new Date(strikeEvents.replayWindow.end)
    this.totalMs   = this.endTime - this.startTime

    this.currentTime    = new Date(this.startTime)
    this.playing        = false
    this.speed          = 300     // seconds of sim time per real second
    this.lastRealTime   = null

    this._firedStrikes  = new Set()
    this._phaseBanner   = null

    this._buildUI()
    this._setupCesiumClock()
    this._attachControls()
    this._tick         = this._tick.bind(this)
  }

  _buildUI() {
    // Phase banner
    const banner = document.createElement('div')
    banner.id = 'phase-banner'
    document.body.appendChild(banner)
    this._phaseBanner = banner

    // Time markers on slider
    const markers = document.getElementById('time-markers')
    const markerTimes = [0, 0.25, 0.5, 0.75, 1]
    markers.innerHTML = markerTimes.map(f => {
      const t = new Date(this.startTime.getTime() + f * this.totalMs)
      return `<span>${t.toISOString().slice(11, 16)}</span>`
    }).join('')

    // Build phase background on slider track
    this._renderPhaseTrack()
  }

  _renderPhaseTrack() {
    const slider = document.getElementById('timeline')
    // We use CSS gradient on the track background via a sibling div
    const track = document.createElement('div')
    track.id = 'phase-track'
    track.style.cssText = `
      position: absolute;
      bottom: 28px;
      left: 0; right: 0;
      height: 4px;
      pointer-events: none;
      z-index: 0;
    `

    const container = document.getElementById('timeline-container')
    container.style.position = 'relative'

    const phases = this.strikeEvents.phases
    const stops = phases.map(p => {
      const s = (new Date(p.start) - this.startTime) / this.totalMs * 100
      const e = (new Date(p.end)   - this.startTime) / this.totalMs * 100
      return `${p.color} ${s.toFixed(1)}% ${e.toFixed(1)}%`
    }).join(', ')

    track.style.background = `linear-gradient(to right, ${stops})`
    track.style.opacity    = '0.35'
    track.style.borderRadius = '2px'
  }

  _setupCesiumClock() {
    const start = Cesium.JulianDate.fromDate(this.startTime)
    const stop  = Cesium.JulianDate.fromDate(this.endTime)

    this.viewer.clock.startTime        = start
    this.viewer.clock.stopTime         = stop
    this.viewer.clock.currentTime      = start.clone()
    this.viewer.clock.clockRange       = Cesium.ClockRange.LOOP_STOP
    this.viewer.clock.multiplier       = this.speed
    this.viewer.clock.shouldAnimate    = false
  }

  _attachControls() {
    const btnPlay   = document.getElementById('btn-play')
    const btnRewind = document.getElementById('btn-rewind')
    const btnFwd    = document.getElementById('btn-fwd')
    const slider    = document.getElementById('timeline')
    const speedSel  = document.getElementById('speed-select')

    btnPlay.addEventListener('click', () => this.togglePlay())

    btnRewind.addEventListener('click', () => {
      this.currentTime = new Date(this.startTime)
      this._firedStrikes.clear()
      this._syncAll()
    })

    btnFwd.addEventListener('click', () => {
      // Jump 30 min sim-time forward
      const t = new Date(this.currentTime.getTime() + 30 * 60 * 1000)
      this.currentTime = t < this.endTime ? t : this.endTime
      this._syncAll()
    })

    slider.addEventListener('input', (e) => {
      const frac = e.target.value / 100
      this.currentTime = new Date(this.startTime.getTime() + frac * this.totalMs)
      this._firedStrikes.clear()
      this._syncAll()
    })

    speedSel.addEventListener('change', (e) => {
      this.speed = Number(e.target.value)
      this.viewer.clock.multiplier = this.speed
    })
  }

  togglePlay() {
    this.playing = !this.playing
    this.viewer.clock.shouldAnimate = this.playing
    document.getElementById('btn-play').textContent = this.playing ? '⏸' : '▶'
    document.getElementById('btn-play').classList.toggle('active', this.playing)

    if (this.playing) {
      this.lastRealTime = performance.now()
      requestAnimationFrame(this._tick)
    }
  }

  _tick(now) {
    if (!this.playing) return

    const dtReal = (now - this.lastRealTime) / 1000
    this.lastRealTime = now

    const dtSim = dtReal * this.speed * 1000
    this.currentTime = new Date(Math.min(
      this.currentTime.getTime() + dtSim,
      this.endTime.getTime()
    ))

    if (this.currentTime >= this.endTime) {
      this.playing = false
      this.viewer.clock.shouldAnimate = false
      document.getElementById('btn-play').textContent = '▶'
      document.getElementById('btn-play').classList.remove('active')
    }

    this._syncAll()
    requestAnimationFrame(this._tick)
  }

  _syncAll() {
    // Sync Cesium clock
    const jd = Cesium.JulianDate.fromDate(this.currentTime)
    this.viewer.clock.currentTime = jd

    // Update slider
    const frac = (this.currentTime - this.startTime) / this.totalMs
    const slider = document.getElementById('timeline')
    slider.value = frac * 100
    slider.style.setProperty('--pct', `${frac * 100}%`)

    // Update time labels
    const elapsed = (this.currentTime - this.startTime) / 1000
    const sign    = elapsed >= 0 ? '+' : '-'
    const abs     = Math.abs(elapsed)
    const hh = String(Math.floor(abs / 3600)).padStart(2, '0')
    const mm = String(Math.floor((abs % 3600) / 60)).padStart(2, '0')
    const ss = String(Math.floor(abs % 60)).padStart(2, '0')
    document.getElementById('current-time-label').textContent = `T${sign}${hh}:${mm}:${ss}`
    document.getElementById('utc-label').textContent = this.currentTime.toISOString().replace('T', ' ').slice(0, 19) + ' UTC'

    // Phase banner
    this._updatePhaseBanner()

    // Fire strike pulses
    this._checkStrikes()

    // Notify external listeners
    if (this.onTimeUpdate) this.onTimeUpdate(this.currentTime, frac)
  }

  _updatePhaseBanner() {
    const t = this.currentTime
    const phase = this.strikeEvents.phases.find(p =>
      t >= new Date(p.start) && t < new Date(p.end))

    if (phase) {
      this._phaseBanner.textContent = phase.label
      this._phaseBanner.style.color  = phase.color
      this._phaseBanner.style.borderColor = phase.color
      this._phaseBanner.style.display = 'block'
    } else {
      this._phaseBanner.style.display = 'none'
    }
  }

  _checkStrikes() {
    for (const strike of this.strikeEvents.strikes) {
      if (this._firedStrikes.has(strike.id)) continue
      const st = new Date(strike.time)
      if (this.currentTime >= st) {
        this._firedStrikes.add(strike.id)
        this._flashStrike()
        if (this.onTimeUpdate) this.onTimeUpdate(this.currentTime, null, strike)
      }
    }
  }

  _flashStrike() {
    const flash = document.getElementById('strike-flash')
    flash.classList.remove('hidden')
    flash.classList.add('active')
    setTimeout(() => flash.classList.remove('active'), 600)
  }

  getCurrentTime() {
    return this.currentTime
  }
}
