import { Runoff, type Skin } from './runoff.ts'
import { clamp, smooth, type Paint } from './simulation.ts'

// One row per polar angle, increasing downwards. Each column follows gravity
// around the ball, independent of the direction the player rolled it.
export const columns = 160
export const rows = columns / 2
const cells = columns * rows
const angle = Math.PI / rows
const sin = Float32Array.from({ length: columns }, (_, i) => Math.sin((i + 0.5) * angle))
const cos = Float32Array.from({ length: columns }, (_, i) => Math.cos((i + 0.5) * angle))
const hz = 30

export class SauceFilm {
  readonly depth = new Float32Array(cells)
  private shadow = new Float32Array(cells)
  private grip = new Float32Array(cells)
  private tick = 0
  private remaining = 0
  private processed = 0
  private falling: Paint[] = []
  private last?: Paint
  private radius: number
  readonly runoff: Runoff
  readonly cellVolume: number
  private edge = new Uint8Array(columns)
  private flux = new Float32Array(columns)

  constructor(radius: number, seed: number, skin?: Skin) {
    this.runoff = new Runoff(skin ?? ((x, y, z) => ({ x: x * radius, y: 0.43 + y * radius, z: z * radius })))
    // The local area is this equatorial cell area times sin(theta).
    this.cellVolume = (radius * angle) ** 2 * 0.043
    for (let i = 0; i < columns; i++) {
      this.edge[i] = Math.round(rows * 0.55 + 1.7 * Math.sin(seed + 6 * (i + 0.5) * angle))
    }
    this.radius = radius
    // Local variations in adhesion guide the flowing front into rivulets.
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < columns; i++) {
        const x = sin[j] * cos[i],
          z = sin[j] * sin[i]
        const groove = Math.sin(11 * x + 7 * z + seed) * Math.cos(10 * z - 7 * x + seed * 2)
        const ridge = Math.cos(19 * x - 5 * z + 5 * seed) * Math.sin(12 * z + 2 * x + seed)
        this.grip[j * columns + i] = 0.34 + (0.04 + 0.14 * sin[j]) * groove + 0.11 * ridge
      }
  }

  // Splat a circular footprint using chord distance on the sphere. The row
  // bounds and the wrapped columns include the pole and the texture seam.
  private stamp(d: Paint) {
    const sauce = d.kind === 'sauce'
    const mayo = d.kind === 'mayo'
    const r = sauce
      ? d.size
      : mayo
        ? 1.7 * d.size + 0.037
        : d.kind === 'aonori'
          ? d.size + 0.036
          : 0.19 * d.size
    const reach = Math.min(2, r / this.radius)
    const inv = 2 / (reach * reach)
    const width = 2 * Math.asin(reach / 2)
    const polar = Math.acos(clamp(d.ny, -1, 1))
    const radial = Math.hypot(d.nx, d.nz)
    const column = Math.floor(Math.atan2(d.nz, d.nx) / angle) + columns
    const first = Math.max(0, Math.floor((polar - width) / angle))
    const end = Math.min(rows, Math.ceil((polar + width) / angle))
    const strength = sauce ? 0.21 * (d.size / 0.37) ** 1.5 : mayo ? 0.67 : d.kind === 'bonito' ? 0.39 : 0.31
    for (let j = first; j < end; j++) {
      // Solve the chord bound for longitude. Close to the pole a
      // single small footprint can extend all the way around a row.
      const bound = (1 - 1 / inv - cos[j] * d.ny) / Math.max(1e-9, sin[j] * radial)
      const radius = Math.min(rows, Math.ceil(Math.acos(clamp(bound, -1, 1)) / angle) + 1)
      for (let x = column - radius; x < column + radius; x++) {
        const i = x % columns
        const k = j * columns + i
        const dot = (cos[i] * d.nx + sin[i] * d.nz) * sin[j] + cos[j] * d.ny
        const w = 1 - (1 - dot) * inv
        if (w <= 0) continue
        if (sauce) this.depth[k] += strength * w * w
        else this.shadow[k] = Math.max(this.shadow[k], strength * w * w)
      }
    }
    if (sauce) this.remaining = hz * 3
  }

  // The crust curves away from the vertical flow slightly below the
  // equator. Start each bead on the wettest channel, then gather its fringe.
  private drain(time: number) {
    const flux = this.flux
    while (true) {
      let peak = -1
      for (let i = 0; i < columns; i++) if (flux[i] > 0 && (peak < 0 || flux[i] > flux[peak])) peak = i
      if (peak < 0) break
      const row = this.edge[peak]
      let total = 0
      for (let k = -5; k <= 5; k++) {
        const q = (peak + k + columns) % columns
        total += flux[q]
        flux[q] = 0
      }
      this.runoff.feed(
        cos[peak],
        sin[peak],
        cos[row],
        total * this.cellVolume,
        this.grip[row * columns + peak],
        time
      )
    }
  }

  // A finite-volume downhill step. Retain a thin stain on the crust and
  // move only surplus liquid. Area changes by sin(theta) between latitudes.
  // Traverse bottom to top so no parcel travels twice in a single step.
  private advance(time: number) {
    const target = Math.floor(time * hz)
    const n = Math.min(this.remaining, target - this.tick)
    const first = this.tick
    this.tick = target
    if (n <= 0) {
      this.runoff.advance(time)
      return false
    }
    this.remaining -= n
    const h = this.depth
    for (let step = 0; step < n; step++) {
      const now = (first + step + 1) / hz
      this.runoff.advance(now)
      let moved = 0
      let draining = false
      for (let j = rows - 2; j >= 0; j--) {
        const speed = 0.66 * sin[j]
        const area = sin[j] / sin[j + 1]
        const start = j * columns
        for (let i = 0; i < columns; i++) {
          const k = start + i
          const mobile = h[k] - this.grip[k]
          if (mobile <= 0) continue
          const flow = mobile * speed * Math.min(1, mobile * 1.32 + 0.11)
          h[k] -= flow
          moved += flow
          if (j >= this.edge[i]) {
            this.flux[i] += flow * sin[j]
            draining = true
            continue
          }
          const q = k + columns
          const amount = flow * area
          // Low-resistance channels collect more of the flow. Bias
          // both neighbours using only fixed grip so sweep order is neutral.
          const left = i === 0 ? q + columns - 1 : q - 1
          const right = i === columns - 1 ? q - columns + 1 : q + 1
          const side = Math.min(0.28, 0.043 / sin[j])
          const l = side + clamp((this.grip[q] - this.grip[left]) * 1.42, 0, 0.2)
          const r = side + clamp((this.grip[q] - this.grip[right]) * 1.42, 0, 0.2)
          h[q] += amount * (1 - l - r)
          h[left] += amount * l
          h[right] += amount * r
        }
      }
      if (draining) this.drain(now)
      if (moved < 0.0001) {
        this.remaining = 0
        break
      }
    }
    this.runoff.advance(time)
    return true
  }

  // Reconstruct from the original squeeze times on undo. A stationary nozzle
  // replaces its latest mayo dot with an ever larger bead at the same point.
  update(history: Paint[], id: number, time: number) {
    let dirty = false
    const prior = history[this.processed - 1]
    if (this.processed && this.last !== prior) {
      if (prior?.kind === 'mayo' && this.last?.line === prior.line && prior.stroke === this.last.stroke) {
        const stop = Math.max(0, this.processed - 3)
        while (this.processed > stop && history[this.processed - 1].stroke === prior.stroke) this.processed--
      } else {
        this.depth.fill(0)
        this.shadow.fill(0)
        this.runoff.reset()
        this.falling.length = 0
        this.processed = this.tick = this.remaining = 0
        this.last = undefined
        dirty = true
      }
    }
    for (; this.processed < history.length; this.processed++) {
      const d = (this.last = history[this.processed])
      if (d.id !== id) continue
      if (d.release && time < d.when + d.release.duration) {
        this.falling.push(d)
        continue
      }
      if (d.kind === 'sauce') this.advance(d.when)
      this.stamp(d)
      dirty = true
    }
    // Only cast a contact shadow when a shaving reaches the skin.
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const d = this.falling[i]
      if (time < d.when + d.release!.duration) continue
      this.stamp(d)
      this.falling.splice(i, 1)
      dirty = true
    }
    return this.advance(time) || dirty
  }

  write(pixels: Uint8Array, offset: number) {
    for (let k = 0; k < cells; k++) {
      const h = this.depth[k]
      pixels[offset++] = Math.round((255 * h) / (0.85 + h))
      pixels[offset++] = Math.round(255 * this.shadow[k])
      // Raised meniscus, in its own channel so shadows never affect normals.
      pixels[offset++] = Math.round(255 * (0.27 * smooth(0.018, 0.14, h) + (0.73 * h) / (1 + h)))
      offset++
    }
  }
}
