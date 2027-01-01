import { clamp, paintLimit, nozzleSpacing, type Pan, type Paint, type Topping } from './simulation.ts'

type Point = { x: number; y: number; z: number }
type Contact = (x: number, z: number) => { id: number; p: Point; normal: Point } | undefined
export const mayoRadius = (amount: number) => 0.011 + 0.029 * amount
export const bandWidth = (amount: number) => 0.18 + 0.34 * amount

export const aimHeight = 1.16
export const slope = 0.34
export const nozzleHeight = 1.61

// Sample the height of earlier toppings in the plane perpendicular to the
// falling garnish. Rebuild once at the first shake following an undo.
const stride = 288,
  scale = 28
class ToppingBed {
  private height = new Float32Array(stride * 192)
  private count = 0
  private last?: Paint
  private cell(x: number, y: number, z: number) {
    return Math.round(x * scale) + 144 + stride * (96 + Math.round((z - y * slope) * scale))
  }
  sample(paint: Paint[], p: Point) {
    if (this.last !== paint[this.count - 1]) {
      this.count = 0
      this.height.fill(0)
    }
    for (; this.count < paint.length; this.count++) {
      const d = (this.last = paint[this.count])
      const k = this.cell(d.x, d.y, d.z)
      if (d.kind === 'sauce') continue
      if (d.kind === 'aonori') {
        this.height[k] = Math.min(0.17, this.height[k] + d.size * 0.28)
        continue
      }
      const mayo = d.kind === 'mayo'
      const radius = scale * (mayo ? d.size * 1.45 : d.size * 0.143)
      const reach = Math.ceil(radius)
      const top = mayo ? d.size * 1.05 : Math.min(0.17, (d.release?.bed ?? 0) + d.size * 0.047)
      for (let i = -reach; i <= reach; i++)
        for (let j = -reach; j <= reach; j++) {
          const q = k + i + j * stride
          const w = Math.max(0, 1 - (i * i + j * j) / (radius * radius))
          this.height[q] = Math.max(this.height[q], top * w)
        }
    }
    return this.height[this.cell(p.x, p.y, p.z)]
  }
}

// Each squeeze has a fixed nozzle orientation and its own continuous paths.
// Sample by distance so a short, fast swipe still leaves an unbroken line.
export class Drizzle {
  private bed = new ToppingBed()
  private serial = 0
  private sx = 0
  private sz = 0
  private direction = false
  private carry = 0
  private idle = 0
  private latest = new Map<number, number>()
  begin(pan: Pan, x: number, z: number) {
    this.serial++
    this.latest.clear()
    this.direction = false
    this.sx = pan.aim.x = x
    this.sz = pan.aim.z = z
    this.carry = this.idle = pan.nozzleAngle = 0
  }
  apply(pan: Pan, kind: Topping, x: number, z: number, dt: number, contact: Contact, reduce = false) {
    if (pan.paint.length >= paintLimit) return
    const mayo = kind === 'mayo',
      liquid = mayo || kind === 'sauce'
    if (mayo && !this.direction && Math.hypot(x - this.sx, z - this.sz) > 0.047) {
      let a = Math.atan2(z - this.sz, x - this.sx)
      if (pan.straight) a = (Math.round(a / (Math.PI / 2)) * Math.PI) / 2
      // Rotating by 180° preserves the same row of three outlets.
      pan.nozzleAngle = Math.atan(Math.tan(a))
      this.direction = true
    }
    const c = Math.cos(pan.nozzleAngle),
      s = Math.sin(pan.nozzleAngle)
    if (mayo && pan.straight) {
      const d = (x - this.sx) * c + (z - this.sz) * s
      x = this.sx + c * d
      z = this.sz + s * d
    }
    const oldX = pan.aim.x,
      oldZ = pan.aim.z
    const dx = x - oldX,
      dz = z - oldZ
    pan.aim.x = x
    pan.aim.z = z
    const travel = Math.hypot(dx, dz)
    const amount = pan.amounts[kind]
    const bonito = kind === 'bonito'
    const speed = travel / Math.max(0.005, dt)
    const rate = liquid ? (mayo ? 1 / 0.034 : 1 / 0.069) : (bonito ? 10 : 66) * (0.26 + amount * 1.36)
    const path = travel * rate
    const continuous = liquid ? (mayo ? 0 : dt * 14 * amount) : dt * (bonito ? 51 : 180) * amount
    const still = mayo && travel < 0.006
    this.idle = still ? this.idle + dt : 0
    const total = path + continuous + (still ? dt * 8 : 0)
    const first = 1 - this.carry
    this.carry += total
    const count = Math.floor(this.carry)
    this.carry -= count
    const lanes = mayo && pan.triple ? 1 : 0
    for (let j = 0; j < count; j++) {
      const w = clamp((j + first) / total)
      const spread = liquid ? 0 : Math.sqrt(Math.random()) * (bonito ? 0.65 : 0.72)
      const a = Math.random() * Math.PI * 2
      for (let k = -lanes; k <= lanes; k++) {
        if (pan.paint.length >= paintLimit) return
        const hit = contact(
          oldX + dx * w + spread * Math.cos(a) - s * nozzleSpacing * k,
          oldZ + dz * w + spread * Math.sin(a) + c * nozzleSpacing * k
        )
        if (!hit) continue
        const { p, id, normal } = hit
        const size = mayo
          ? mayoRadius(amount) * (0.91 + 0.24 / (1 + speed * 0.25) + Math.min(2.6, this.idle * 1.85))
          : kind === 'sauce'
            ? bandWidth(amount) * (0.97 + 0.08 / (1 + speed * 0.1))
            : bonito
              ? 0.48 + Math.random() * 0.83
              : 0.007 + 0.02 * Math.random() ** 1.4
        const line = 4 * this.serial + k
        const previous = this.latest.get(line)
        const q = previous === undefined ? undefined : pan.paint[previous]
        const angle = Math.random() * Math.PI * 2
        const dot: Paint = {
          release: liquid
            ? undefined
            : {
                x: oldX + dx * w,
                z: oldZ + dz * w + (nozzleHeight - aimHeight) * slope,
                bed: this.bed.sample(pan.paint, p),
                duration: reduce
                  ? 0
                  : Math.sqrt(Math.max(0.05, nozzleHeight - p.y)) *
                    (bonito ? 0.58 : 0.31) *
                    (1 + 0.15 * Math.sin(5 * angle)),
              },
          kind,
          id,
          stroke: this.serial,
          line,
          when: pan.finishTime,
          x: p.x,
          y: p.y,
          z: p.z,
          nx: normal.x,
          ny: normal.y,
          nz: normal.z,
          size,
          angle,
        }
        // Hold the bottle still to pool a single dollop, without stacking rings.
        if (
          still &&
          previous !== undefined &&
          q &&
          q.id === id &&
          (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 0.000016
        ) {
          pan.paint[previous] = dot
          continue
        }
        this.latest.set(line, pan.paint.length)
        pan.paint.push(dot)
        if (id >= 0) pan.served[id].topping[kind]++
      }
    }
  }
}
