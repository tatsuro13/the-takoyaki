import { clamp } from './simulation.ts'

type Point = { x: number; y: number; z: number }
export type Skin = (x: number, y: number, z: number) => Point
export const floorY = -0.488
export const boatWidth = 8.41,
  boatDepth = 4.21
export const stainWidth = 512,
  stainHeight = 256
export const layerHeight = 0.014
// Lengths are in game units (a full ball has a radius of about one).
// Keep some time for the eye to follow the short fall to the boat.
const gravity = 26
const initialSpeed = 0.64
export const dropRadius = (volume: number) => Math.cbrt(volume * (3 / (4 * Math.PI)))

export type Outlet = {
  anchor: Point
  dx: number
  dz: number
  limit: number
  volume: number
  start: number
  due: number
  pool: Pool
}
export type Drop = Point & {
  outlet: Outlet
  volume: number
  radius: number
  released: number
  lands: number
}

export class Pool {
  volume = 0
  lastDrop = 0
  last = -Infinity
  private initial = 0
  private target = 0
  radius(time: number) {
    return this.target - (this.target - this.initial) * Math.exp(-9 * (time - this.last))
  }
  absorb(d: Drop) {
    this.initial = Math.max(this.radius(d.lands), 0.58 * d.radius)
    this.lastDrop = d.radius
    this.last = d.lands
    this.volume += d.volume
    this.target = 2.52 * dropRadius(this.volume)
  }
}

export function dropY(d: Drop, time: number) {
  const t = clamp(time, d.released, d.lands) - d.released
  return d.y - t * (initialSpeed + 0.5 * gravity * t)
}

// Position of the swollen tip immediately before the neck breaks. Both the
// hanging mesh and the ballistic path start from the same point.
export const wetTip = (o: Outlet) => Math.min(o.volume * 0.93, o.limit * 2.65)
export const offset = 0.036
// The wet area spreads farther along than across the wood grain.
// At the folded edge excess liquid spreads back into the boat.
export function footprint(o: Outlet, time: number) {
  const r = o.pool.radius(time)
  const x = o.anchor.x + offset * o.dx,
    z = o.anchor.z + offset * o.dz
  const rx = Math.min(1.08 * r, 1)
  const rz = Math.min(0.93 * r, 1)
  return { x: clamp(x, -4.18 + rx, 4.18 - rx), z: clamp(z, -2.09 + rz, 2.09 - rz), rx, rz }
}

export function sag(o: Outlet, radius: number) {
  return Math.min(3.08 * radius, Math.max(0, o.anchor.y - floorY - radius) * 0.79)
}

export class Runoff {
  readonly outlets: Outlet[] = []
  readonly falling: Drop[] = []
  private skin: Skin
  constructor(skin: Skin) {
    this.skin = skin
  }
  reset() {
    this.outlets.length = this.falling.length = 0
  }
  // Neighbouring streams meet in a single bead. Compare directions in 3D so
  // the seam between the last and first longitude cannot split a drop.
  feed(dx: number, dz: number, tilt: number, volume: number, grip: number, time: number) {
    let o = this.outlets.find((p) => p.dx * dx + p.dz * dz > 0.956)
    if (!o) {
      const r = Math.sqrt(1 - tilt * tilt)
      o = {
        anchor: this.skin(dx * r, tilt, dz * r),
        dx,
        dz,
        limit: 0.00115 + 0.00162 * grip,
        volume: 0,
        start: Infinity,
        due: Infinity,
        pool: new Pool(),
      }
      this.outlets.push(o)
    }
    o.volume += volume
    if (o.volume >= o.limit && o.due === Infinity) this.stretch(o, time)
  }
  private stretch(o: Outlet, time: number) {
    o.start = time
    o.due = time + 0.095 + (0.255 * o.limit) / o.volume
  }
  advance(time: number) {
    for (const o of this.outlets) {
      // Large pours can sustain several successive drops. The little bead
      // left on the crust belongs to the next one, never to both.
      while (Number.isFinite(o.due) && o.due <= time) {
        const released = o.due
        const volume = wetTip(o)
        o.volume -= volume
        const radius = dropRadius(volume)
        const y = o.anchor.y - sag(o, radius)
        const gap = Math.max(0, y - radius - floorY)
        const duration = (Math.sqrt(initialSpeed ** 2 + 2 * gravity * gap) - initialSpeed) / gravity
        this.falling.push({
          x: o.anchor.x + o.dx * offset,
          y,
          z: o.anchor.z + o.dz * offset,
          volume,
          radius,
          outlet: o,
          released,
          lands: released + duration,
        })
        if (o.volume >= o.limit) this.stretch(o, released)
        else o.due = o.start = Infinity
      }
    }
    for (let i = 0; i < this.falling.length;) {
      const d = this.falling[i]
      if (time < d.lands) {
        i++
        continue
      }
      d.outlet.pool.absorb(d)
      this.falling.splice(i, 1)
    }
  }
}
