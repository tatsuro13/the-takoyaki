import { crown } from './boil.ts'
import { consistency } from './dough.ts'
import {
  beyond,
  cellAt,
  holeX,
  holeZ,
  wellAt,
  edge,
  gx,
  gz,
  halfWidth,
  halfDepth,
  type Iron,
} from './iron.ts'
import { deform, pinPosition, pose } from './surface.ts'
import { clamp, level, smooth, type Pan, type Portion } from './simulation.ts'

// World positions in well radii. A unit of volume fills a hemisphere.
// All moving liquid belongs to the pan, including material still on a tool.
class Point {
  x = 0
  y = 0
  z = 0
  set(x: number, y: number, z: number) {
    this.x = x
    this.y = y
    this.z = z
    return this
  }
  copy(v: Point) {
    return this.set(v.x, v.y, v.z)
  }
  distance(v: Point) {
    return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z)
  }
}
function surface(pan: Pan, x: number, z: number) {
  const i = wellAt(x, z)
  if (i >= 0) {
    const p = pan.items[i],
      d = p.dough
    const dx = x - holeX(i),
      dz = z - holeZ(i)
    const r2 = dx * dx + dz * dz
    const wall = -0.93 * Math.sqrt(1 - r2)
    if (!p.amount) return wall
    const h = level(p)
    if (!p.turns) return Math.max(wall, h + crown(p, dx, dz) + d.waveX * dx + d.waveZ * dz)
    const close = smooth(0.27, 1.94, p.turns)
    const side = Math.max(0, -d.basis[1] * dx - d.basis[7] * dz)
    const size = 0.94 * clamp(Math.cbrt(p.amount / 1.19), 0.2, 1)
    const top = Math.sqrt(Math.max(0, size * size - r2)) - 0.78 * (1 - size) + d.lift
    return Math.max(wall, h + (top - h) * (close + smooth(0.01, 0.59, side) * (1 - close)))
  }
  const edge = beyond(x, z)
  const k = cellAt(x, z)
  const mass = k < 0 ? 0 : pan.iron.liquid[k] + pan.iron.crust[k]
  return (
    (edge < 0.14 ? 0.019 : edge < 0.34 ? 0.108 : -0.9) + 0.054 * clamp(mass * 710) + 0.072 * clamp(mass * 75)
  )
}
const ledge = Array.from(edge.keys()).filter((k) => edge[k] > 0.29 && edge[k] < 0.34)
type Source = 'pick' | 'lip' | 'spout' | 'rim'
export class Thread {
  top = new Point()
  foot = new Point()
  bead = new Point()
  velocity = new Point()
  age = 0
  // Accumulated extensional strain and neck drainage, then time since pinch-off.
  neck = 0
  split = 0
  span = 0
  angle = 0
  speed = 0
  kind: Source
  origin: number
  volume: number
  tack: number
  constructor(kind: Source, origin: number, volume: number, tack: number) {
    this.kind = kind
    this.origin = origin
    this.volume = volume
    this.tack = tack
  }
  get radius() {
    return Math.cbrt(0.5 * this.volume)
  }
  get pendant() {
    return this.kind === 'spout' || this.kind === 'rim'
  }
  get breakTime() {
    return this.pendant ? 0.253 + 0.28 * this.tack : 0.105 + 0.12 * this.tack
  }
}
export class Parcel extends Point {
  age = 0
  vx = 0
  vy = 0
  vz = 0
  volume: number
  jet: number
  constructor(volume: number, jet = 0) {
    super()
    this.volume = volume
    this.jet = jet
  }
}
export type Impact = { x: number; y: number; z: number; age: number; size: number; jet: boolean }
const substep = 1 / 120
const gravity = 44
export class BatterFlow {
  threads: Thread[] = []
  falling: Parcel[] = []
  impacts: Impact[] = []
  pin?: Thread
  private aim = new Point()
  private lipCount = 0
  private run = 0
  private serial = 0
  private reserve = 0
  private nozzle = new Point()
  private elapsed = 0
  private travel = 0
  private lastX = 0
  private lastZ = 0
  get airborne() {
    let total = this.reserve
    for (const b of this.threads) total += b.volume
    for (const b of this.falling) total += b.volume
    return total
  }
  get pouring() {
    return this.run > 0
  }
  track(x: number, z: number) {
    this.aim.set(x, 0, z)
  }
  beginPick(x: number, z: number) {
    this.track(x, z)
    this.lipCount = 0
    this.dropTool('pick')
  }
  // Pick up a small amount from the surface on withdrawal. A dry, closed
  // shell doesn't make strings. A newly topped-up one can do so again.
  lift(pan: Pan, i: number, x: number, z: number, contactY?: number) {
    if (this.pin) return
    const p = pan.items[i]
    if (!p || p.plated || p.amount < 0.025) return
    const f = pose(p),
      d = p.dough
    const wetness = clamp((f.liquid * 0.85 + f.tack * 0.73) * (1 - f.shaped) + d.fresh * 0.68)
    if (wetness < 0.12) return
    const dx = x - holeX(i),
      dz = z - holeZ(i)
    if (Math.hypot(dx, dz) > f.xScale + 0.145 && !d.peeling && !d.torn) return
    const volume = Math.min(p.amount * 0.025, (0.0036 + 0.0045 * f.tack) * wetness)
    const thread = new Thread('pick', i, volume, f.tack)
    if (contactY !== undefined) thread.top.set(x, contactY, z)
    else if (d.held) {
      pinPosition(f, thread.top)
      thread.top.x += holeX(i)
      thread.top.z += holeZ(i)
    } else thread.top.set(x, surface(pan, x, z), z)
    const r = Math.min(1, (0.91 * f.xScale) / Math.max(0.01, Math.hypot(dx, dz)))
    const fx = holeX(i) + dx * r,
      fz = holeZ(i) + dz * r
    thread.foot.set(fx, surface(pan, fx, fz), fz)
    thread.bead.copy(thread.top)
    thread.speed = clamp(d.fast / 13)
    this.track(x, z)
    this.pin = thread
    this.threads.push(thread)
    p.amount -= volume
  }
  // A second, shorter bridge clings between the rising skin and the
  // wetted iron. Its upper end travels in the skin's material frame.
  private peel(pan: Pan, p: Portion) {
    const d = p.dough
    if (
      this.lipCount === 2 ||
      !d.engaged ||
      d.bridge < 0.16 ||
      p.turns < (this.lipCount ? 0.46 : 0.14) ||
      p.turns > 1.18 ||
      p.amount < 0.32
    )
      return
    const { tack, liquid, closed } = consistency(p)
    if (tack + liquid < 0.31) return
    const second = this.lipCount++ === 1
    const v = (second ? 0.0013 : 0.0023) * (tack + liquid * 0.26) * (1 - 0.6 * closed)
    const b = new Thread('lip', p.index, v, tack)
    // Offset from the pin toward the visible side of the rim.
    const side = Math.cos(d.anchor) >= 0 ? 1 : -1
    b.angle = d.anchor + side * ((second ? 1.19 : 0.81) + 0.11 * Math.sin(p.index * 4))
    b.speed = second ? 0.5 : 0
    const x = holeX(p.index) + 1.052 * Math.cos(b.angle),
      z = holeZ(p.index) + 1.052 * Math.sin(b.angle)
    b.foot.set(x, surface(pan, x, z), z)
    this.followLip(b, p)
    b.bead.copy(b.top)
    this.threads.push(b)
    p.amount -= v
  }
  private followLip(b: Thread, p: Portion) {
    const f = pose(p)
    // The liquid slides down the convex wall while the crust rotates
    // past it. Locate the wetted shoulder in material coordinates.
    const d = p.dough
    const c = Math.cos(d.anchor),
      s = Math.sin(d.anchor)
    const side = Math.sin(b.angle - d.anchor)
    const radial = Math.cos(b.angle - d.anchor)
    const roll = Math.max(0, (Math.abs(p.orientation - d.initial) * Math.PI) / 2 - 0.46)
    const u = radial * Math.cos(roll)
    const y = radial * Math.sin(roll)
    deform(
      f,
      (u * c - side * s) * f.xScale,
      f.surface - y * (0.927 + f.surface),
      (u * s + side * c) * f.xScale,
      smooth(-0.37, 0.18, -y),
      b.top
    )
    const outward = 1 + 0.024 * f.tack
    b.top.x = holeX(p.index) + b.top.x * outward
    b.top.z = holeZ(p.index) + b.top.z * outward
  }
  // Gather only mobile liquid on the downhill side of the rim. Leave
  // the stuck film behind. The bead clears the metal before falling.
  runoff(iron: Iron) {
    let cell = -1,
      peak = 0.00064
    for (const k of ledge) {
      if (iron.liquid[k] <= peak) continue
      if (this.threads.some((b) => b.kind === 'rim' && Math.hypot(gx(k) - b.top.x, gz(k) - b.top.z) < 0.48))
        continue
      cell = k
      peak = iron.liquid[k]
    }
    if (cell < 0) return
    const x = gx(cell),
      z = gz(cell)
    let amount = 0
    iron.brush(x, z, 0.266, (k, w) => {
      if (edge[k] < 0.15 || edge[k] > 0.34) return
      const take = Math.max(0, Math.min(0.006 - amount, (iron.liquid[k] - 0.00021) * w * 0.74))
      iron.liquid[k] -= take
      amount += take
    })
    const trail = iron.trails.get(cell) ?? { length: 0, wet: 0 }
    trail.wet += amount
    iron.trails.set(cell, trail)
    const b = new Thread('rim', -1, amount, clamp(0.63 - peak * 106))
    b.top.set(x, 0.151, z)
    b.bead.copy(b.top)
    b.angle =
      Math.abs(x) - halfWidth > Math.abs(z) - halfDepth ? (x > 0 ? 0 : Math.PI) : (Math.sign(z) * Math.PI) / 2
    b.split = 0.001
    this.threads.push(b)
  }
  // Sample the moving spout. The front, middle and tail of the pour are
  // in flight at the same time and keep their own launch coordinates.
  dispense(x: number, z: number, dt: number) {
    if (dt <= 0 || cellAt(x, z) < 0) return
    if (!this.run) {
      this.dropTool('spout')
      this.run = ++this.serial
      this.elapsed = this.travel = 0
      this.lastX = x
      this.lastZ = z
    }
    const y = beyond(x, z) > 0.31 ? 0.64 : 1.54
    this.nozzle.set(x, y, z)
    this.elapsed += dt
    const volume = dt * 1.045
    const hold = Math.min(0.0065 - this.reserve, volume * 0.078)
    this.reserve += hold
    const n = Math.ceil(dt / substep)
    const vx = clamp((x - this.lastX) / dt, -12, 12) * 0.12
    const vz = clamp((z - this.lastZ) / dt, -12, 12) * 0.12
    for (let j = 0; j < n; j++) {
      const b = new Parcel((volume - hold) / n, this.run)
      b.set(x, y, z)
      b.vx = vx
      b.vz = vz
      b.vy = -4.9 - 0.64 * smooth(0, 0.14, this.elapsed)
      b.age = -this.travel - ((j + 0.5) * dt) / n
      this.falling.push(b)
    }
    this.lastX = x
    this.lastZ = z
    this.travel += dt
  }
  stopPour() {
    if (!this.run) return
    // The last film on the lip gathers into one pendant drop.
    if (this.reserve > 0) {
      const b = new Thread('spout', -1, this.reserve, 0.22)
      b.top.copy(this.nozzle)
      b.bead.copy(b.top)
      b.foot.copy(b.top)
      b.split = 0.001
      this.threads.push(b)
      this.reserve = 0
    }
    this.run = 0
    this.track(this.nozzle.x, this.nozzle.z)
  }
  dropTool(kind: 'pick' | 'spout') {
    for (const b of this.threads) if (b.kind === kind) this.detach(b)
    if (kind === 'pick') this.pin = undefined
  }
  private detach(b: Thread) {
    if (!b.volume) return
    const drop = new Parcel(b.volume)
    drop.copy(b.bead)
    drop.vx = clamp(b.velocity.x * 0.62, -3.3, 3.3)
    drop.vz = clamp(b.velocity.z * 0.62, -3.3, 3.3)
    drop.vy = clamp(b.velocity.y, -5, 0.18)
    this.falling.push(drop)
    b.volume = 0
  }
  private advanceThread(pan: Pan, b: Thread, h: number) {
    const top = b.top,
      bead = b.bead,
      foot = b.foot
    const x = top.x,
      z = top.z
    b.age += h
    if (b.kind === 'lip') {
      const p = pan.items[b.origin]
      this.followLip(b, p)
      if (!p.dough.held || !p.dough.engaged || top.y < foot.y - 0.04) b.neck += h * 5
    } else if (b.kind !== 'rim') {
      const pick = b.kind === 'pick'
      // The tool rises out of the surface on release. Limit the distance
      // it can pull the thread in one tick, including when the mouse jumps.
      const rise = pick ? 1.3 + 0.21 * b.tack : 1.72
      const up = pick
        ? Math.max(0.16, surface(pan, this.aim.x, this.aim.z))
        : beyond(this.aim.x, this.aim.z) > 0.31
          ? -0.9
          : 0
      const dx = this.aim.x - top.x,
        dz = this.aim.z - top.z
      const follow = Math.min(1 - Math.exp(-h * 38), (h * 15) / Math.max(0.001, Math.hypot(dx, dz)))
      top.x += dx * follow
      top.z += dz * follow
      top.y += (up + rise - top.y) * (1 - Math.exp(-h * (pick ? 12 : 23)))
    }
    const vx = (top.x - x) / h,
      vz = (top.z - z) / h
    const suspended = b.pendant
    if (!suspended) {
      const height = surface(pan, foot.x, foot.z)
      foot.y += (height - foot.y) * (1 - Math.exp(-28 * h))
    }
    const span = top.distance(foot)
    // Gravity draws the liquid into a pendant bead. As the bridge
    // lengthens it feeds the bead, losing thickness and tensile strength.
    if (!b.split) {
      const extension = Math.max(0, span - b.span)
      const yank = smooth(3, 14, Math.hypot(vx, vz))
      b.neck += extension * (0.492 - 0.259 * b.tack + 0.092 * b.speed + 0.156 * yank)
      b.neck += h * (1.79 - 1.08 * b.tack) * (0.79 + span * 0.63 + 0.62 * b.speed)
      if (b.neck >= 1 || span > 2.48 || b.age > 1.3) b.split = h
    } else b.split += h
    b.span = span
    const delay = b.breakTime
    const grow = smooth(0, delay, b.split)
    const hanging = suspended
      ? 0.058 + 0.62 * grow
      : (b.kind === 'lip' ? 0.036 : 0.062) + 0.225 * clamp(b.neck) + 0.27 * grow
    const lower = suspended ? 0 : 0.122 * (1 - grow)
    const bulge = b.kind === 'lip' ? 0.075 : b.kind === 'rim' ? 0.156 : 0
    const tx = top.x + (foot.x - top.x) * lower + bulge * Math.cos(b.angle)
    const tz = top.z + (foot.z - top.z) * lower + bulge * Math.sin(b.angle)
    const ty = top.y - hanging
    const stiffness = 46 - 18 * grow
    const v = b.velocity
    const drag = (1.5 + 0.4 * b.tack) * stiffness
    v.x += h * ((tx - bead.x) * stiffness ** 2 - drag * v.x + vx * 7)
    v.z += h * ((tz - bead.z) * stiffness ** 2 - drag * v.z + vz * 7)
    v.y += h * ((ty - bead.y) * stiffness ** 2 - drag * v.y - gravity)
    bead.x += h * v.x
    bead.y += h * v.y
    bead.z += h * v.z
    if (b.split >= delay || bead.distance(top) > 1.13 || (span > 2.82 && !suspended)) this.detach(b)
  }
  tick(pan: Pan) {
    if (pan.picked >= 0) this.peel(pan, pan.items[pan.picked])
    this.travel = Math.max(0, this.travel - substep)
    if (!this.threads.length && !this.falling.length && !this.impacts.length && !this.pin) return
    const h = substep
    for (let j = this.impacts.length - 1; j >= 0; j--) {
      const s = this.impacts[j]
      s.age += h
      if (s.age > 0.235) this.impacts.splice(j, 1)
    }
    for (let j = this.threads.length - 1; j >= 0; j--) {
      const b = this.threads[j]
      if (b.volume) this.advanceThread(pan, b, h)
      if (!b.volume) this.threads.splice(j, 1)
    }
    if (this.pin && !this.pin.volume) {
      const tip = this.pin.top
      const k = 1 - Math.exp(-h * 11)
      tip.x += (this.aim.x - tip.x) * k
      tip.z += (this.aim.z - tip.z) * k
      tip.y += (Math.max(0, surface(pan, tip.x, tip.z)) + 0.18 - tip.y) * k
      this.pin.split += h
      if (this.pin.split > 0.52) this.pin = undefined
    }
    for (let j = this.falling.length - 1; j >= 0; j--) {
      const b = this.falling[j]
      b.age += h
      if (b.age <= 0) continue
      const t = Math.min(b.age, h),
        g = b.jet ? 74 : gravity
      b.x += t * b.vx
      b.z += t * b.vz
      b.y += t * (b.vy - g * t * 0.5)
      b.vy -= g * t
      const height = surface(pan, b.x, b.z)
      if (b.y > height + 0.012) continue
      this.falling.splice(j, 1)
      pan.pour(b.x, b.z, b.volume)
      const last = this.impacts.at(-1)
      if (b.jet && last?.jet && last.age < 0.065) continue
      this.impacts.push({
        x: b.x,
        y: height,
        z: b.z,
        age: 0,
        jet: !!b.jet,
        size: b.jet ? 0.14 : Math.cbrt(0.5 * b.volume),
      })
    }
  }
}
