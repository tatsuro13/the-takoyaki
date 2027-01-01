import type { Pan } from './simulation'
import { clamp, wet } from './simulation'

// A continuous, filtered frying sound plus short transients for individual actions.
export class KitchenAudio {
  private ctx?: AudioContext
  private bus?: GainNode
  private fry?: GainNode
  private noise?: AudioBuffer
  muted = false
  private paused = false
  private vents = new WeakMap<object, number>()

  start() {
    if (!window.AudioContext) return
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext())
      const master = (this.bus = c.createGain())
      master.gain.value = this.muted ? 0 : 0.44
      master.connect(c.destination)
      const b = (this.noise = c.createBuffer(1, 2 * c.sampleRate, c.sampleRate))
      const a = b.getChannelData(0)
      for (let j = 0; j < a.length; j++) a[j] = 2 * Math.random() - 1
      const hiss = c.createBufferSource()
      hiss.buffer = b
      hiss.loop = true
      const bp = c.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = 3500
      bp.Q.value = 0.56
      this.fry = c.createGain()
      this.fry.gain.value = 0
      hiss.connect(bp).connect(this.fry).connect(master)
      hiss.start()
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }
  silence(paused: boolean) {
    this.paused = paused
    if (this.ctx && this.bus)
      this.bus.gain.setTargetAtTime(this.muted || paused ? 0 : 0.44, this.ctx.currentTime, 0.012)
  }
  toggle() {
    this.muted = !this.muted
    this.start()
    this.silence(this.paused)
    if (!this.muted) this.chime()
  }
  private tone(hz: number, vol: number, length: number, delay = 0, end = hz) {
    const c = this.ctx
    if (!c || !this.bus || this.muted) return
    const t = c.currentTime + delay,
      o = c.createOscillator(),
      gain = c.createGain()
    o.frequency.setValueAtTime(hz, t)
    o.frequency.exponentialRampToValueAtTime(end, t + length)
    gain.gain.setValueAtTime(0.00001, t)
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.003)
    gain.gain.exponentialRampToValueAtTime(0.00001, t + length)
    o.connect(gain).connect(this.bus)
    o.start(t)
    o.stop(t + length)
  }
  private rustle(freq: number, volume: number, duration: number) {
    const c = this.ctx
    if (!c || !this.noise || !this.bus || this.muted) return
    const source = c.createBufferSource(),
      gain = c.createGain(),
      filter = c.createBiquadFilter()
    source.buffer = this.noise
    filter.type = 'bandpass'
    filter.frequency.value = freq
    filter.Q.value = 1.3
    const t = c.currentTime
    gain.gain.setValueAtTime(volume, t)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    source.connect(filter).connect(gain).connect(this.bus)
    source.start(t, Math.random() * 0.4)
    source.stop(t + duration)
  }
  clink() {
    const f = 900 + Math.random() * 160
    this.tone(f, 0.12, 0.14)
    this.tone(f * 2.37, 0.084, 0.24)
    this.tone(f * 3.7, 0.047, 0.21)
    this.rustle(2400, 0.22, 0.12)
  }
  touch() {
    this.tone(1270, 0.044, 0.089, 0, 1180)
    this.rustle(1780, 0.102, 0.068)
  }
  roll() {
    this.rustle(1050, 0.17, 0.11)
    this.tone(355 + Math.random() * 65, 0.064, 0.095, 0.045, 185)
  }
  tear() {
    this.rustle(485, 0.25, 0.27)
    this.tone(240, 0.059, 0.11, 0, 115)
  }
  peel() {
    this.rustle(1410, 0.24, 0.19)
    this.tone(690, 0.044, 0.1, 0, 370)
  }
  brush() {
    this.rustle(650, 0.27, 0.22)
  }
  pour() {
    this.rustle(1910, 0.32, 0.95)
    this.tone(300, 0.08, 0.175, 0, 145)
  }
  drop() {
    this.tone(425, 0.14, 0.15, 0, 150)
    this.rustle(840, 0.19, 0.19)
  }
  choose() {
    this.tone(510, 0.097, 0.081, 0, 348)
    this.tone(991, 0.033, 0.06)
  }
  chime() {
    ;[659, 880, 1109, 1318].forEach((f, i) => this.tone(f, 0.15, 0.61, i * 0.086))
  }
  update(pan: Pan | undefined, dt: number) {
    const c = this.ctx
    if (!c || !this.fry) return
    let sizzle = 0
    if (pan)
      for (const p of pan.items)
        if (wet(p)) {
          const f = p.boil
          sizzle +=
            clamp(1 - p.heat / 590, 0.18) *
            pan.temperature *
            (0.67 + 0.43 * p.oil + 0.32 * clamp(p.oilMl - 0.52) + 0.46 * f.activity)
          if (f.vents > (this.vents.get(f) ?? 0) && Math.random() < 0.28 * f.activity) {
            const hz = 510 + Math.random() * 510
            this.tone(hz, 0.022, 0.037, 0, hz * 1.54)
            this.rustle(1270, 0.062, 0.057)
          }
          this.vents.set(f, f.vents)
        }
    this.fry.gain.setTargetAtTime(0.041 * Math.sqrt(sizzle), c.currentTime, 0.17)
    if (Math.random() < dt * sizzle * 2.3)
      this.rustle(1750 + Math.random() * 4200, 0.033 + 0.115 * Math.random(), 0.012 + Math.random() * 0.06)
  }
}
