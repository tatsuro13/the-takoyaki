// Distances in well radii. A unit of batter fills one hemisphere to the lip.
export const cols = 6
export const rows = 4
export const wells = cols * rows
export const pitch = 2.29
export const halfWidth = (cols * pitch) / 2
export const halfDepth = (rows * pitch) / 2
export const holeX = (i: number) => ((i % cols) + 0.5) * pitch - halfWidth
export const holeZ = (i: number) => (Math.floor(i / cols) + 0.5) * pitch - halfDepth
export function wellAt(x: number, z: number, radius = 0.986) {
  const c = Math.floor((x + halfWidth) / pitch)
  const r = Math.floor((z + halfDepth) / pitch)
  if (c < 0 || c >= cols || r < 0 || r >= rows) return -1
  const i = c + cols * r
  return (x - holeX(i)) ** 2 + (z - holeZ(i)) ** 2 < radius * radius ? i : -1
}
export const beyond = (x: number, z: number) => Math.max(Math.abs(x) - halfWidth, Math.abs(z) - halfDepth)
export const cellSize = pitch / 18
const margin = 26
export const width = cols * 18 + 2 * margin
export const height = rows * 18 + 2 * margin
const count = width * height
export const gx = (i: number) => ((i % width) + 0.5 - width / 2) * cellSize
export const gz = (i: number) => (Math.floor(i / width) + 0.5 - height / 2) * cellSize
export const cellAt = (x: number, z: number) => {
  const a = Math.floor(x / cellSize + width / 2),
    b = Math.floor(z / cellSize + height / 2)
  return a >= 0 && a < width && b >= 0 && b < height ? b * width + a : -1
}
export const drain = new Int8Array(count)
export const edge = new Float32Array(count)
export const grain = new Float32Array(count)
const pin = new Float32Array(count)
const slope = new Float32Array(count)
const inward = new Int32Array(count).fill(-1)
const oilCells: number[][] = Array.from({ length: wells }, () => [])
export const filmMl = 0.00155
export const ringCells: number[][] = Array.from({ length: wells }, () => [])
for (let k = 0; k < count; k++) {
  const x = gx(k),
    z = gz(k)
  drain[k] = wellAt(x, z, 0.975)
  const i = wellAt(x, z, 1.14)
  if (i >= 0 && wellAt(x, z, 1.056) >= 0) {
    oilCells[i].push(k)
    const dx = x - holeX(i),
      dz = z - holeZ(i)
    const d = Math.hypot(dx, dz)
    if (d < 1.018 && d > 0.235) inward[k] = cellAt(x - (cellSize * dx) / d, z - (cellSize * dz) / d)
  }
  if (i >= 0 && Math.hypot(x - holeX(i), z - holeZ(i)) > 0.885) ringCells[i].push(k)
  const d = (edge[k] = beyond(x, z))
  const noise = Math.sin(39.17 * k + 1.9) * 13357.5
  const rough = (grain[k] = noise - Math.floor(noise))
  // Local variations in adhesion leave an uneven film behind the advancing edge.
  pin[k] = (0.00015 + 0.0003 * rough) * (drain[k] >= 0 ? 0.35 : 1)
  slope[k] = d < 0.13 ? 0 : d < 0.26 ? 0.00072 : d < 0.38 ? -0.00008 : -0.00062
}

type Cup = { amount: number; heat: number; turns: number; oil: number; filling: { tako: number } }
export const capacity = (p: Cup) =>
  p.turns ? Math.max(1.42, p.amount) : 1 - Math.min(0.4, p.filling.tako * 0.105)
// Thin film on the common iron surface. A cell holds mobile batter and an
// independent coagulated layer. Only the mobile volume can enter an open cup.
export class Iron {
  liquid = new Float32Array(count)
  crust = new Float32Array(count)
  oil = new Float32Array(count)
  oilRevision = 0
  private running = new Set<number>()
  heat = new Float32Array(count)
  private change = new Float32Array(count)
  revision = 0
  trails = new Map<number, { length: number; wet: number }>()
  private moving = 0
  private splash = 0
  private tick = 0
  soiled = false

  deposit(x: number, z: number, volume: number) {
    const k = cellAt(x, z)
    if (k < 0 || volume <= 0) return
    // Part of the impact volume breaks into little satellite drops.
    this.splash += volume
    while (this.splash >= 0.037 && volume > 0.00018) {
      this.splash -= 0.037
      const a = grain[(k + this.revision * 173) % count] * Math.PI * 2
      const radius = 0.71 + grain[(k + this.revision * 191) % count] * 1.2
      const j = cellAt(x + radius * Math.cos(a), z + radius * Math.sin(a))
      if (j >= 0 && drain[j] < 0) {
        const spray = 0.000064 + grain[j] * 0.000107
        this.liquid[j] += spray
        volume -= spray
      }
      this.revision++
    }
    this.liquid[k] += volume
    this.moving = 155
    this.soiled = true
    this.revision++
  }
  // Sample actual utensil footprints, also on the worktop outside the raised lip.
  brush(x: number, z: number, radius: number, fn: (k: number, w: number) => void) {
    const k = cellAt(x, z)
    if (k < 0) return
    const n = Math.ceil(radius / cellSize)
    for (let a = -n; a <= n; a++) {
      for (let j = k + a * width - n; j <= k + a * width + n; j++) {
        if (j < 0 || j >= count) continue
        const d = ((gx(j) - x) ** 2 + (gz(j) - z) ** 2) / (radius * radius)
        if (d < 1) fn(j, 1 - d)
      }
    }
    this.revision++
  }
  // A cell can hold a pool as well as a thin lubricating film. Normalize
  // the footprint so pressure changes the contact area without creating oil.
  grease(x: number, z: number, ml: number, radius = 0.51) {
    if (ml <= 0 || cellAt(x, z) < 0) return
    let sum = 0
    this.brush(x, z, radius, (_, w) => (sum += w))
    this.brush(x, z, radius, (k, w) => {
      this.oil[k] += (ml * w) / (sum * filmMl)
      const i = wellAt(gx(k), gz(k), 1.018)
      if (i >= 0) this.running.add(i)
    })
    this.oilRevision++
  }
  // Leave a film on the side wall. Only the surplus drains into the bottom
  // of the well. Apply transfers together to avoid a directional bias.
  settleOil(dt: number, update: (i: number) => void) {
    if (!this.running.size) return
    const delta = this.change
    for (const i of this.running) {
      let changed = false
      for (const k of oilCells[i]) delta[k] = 0
      for (const k of oilCells[i]) {
        if (this.oil[k] < 0.735 || inward[k] < 0) continue
        const amount = (this.oil[k] - 0.72) * Math.min(1, dt * 5.4)
        delta[k] -= amount
        delta[inward[k]] += amount
        changed = true
      }
      if (!changed) this.running.delete(i)
      else {
        for (const k of oilCells[i]) {
          this.oil[k] += delta[k]
          delta[k] = 0
        }
        update(i)
        this.oilRevision++
        this.revision++
      }
    }
  }
  measure(i: number) {
    let amount = 0,
      coated = 0,
      pool = 0
    for (const k of oilCells[i]) {
      amount += this.oil[k]
      if (inward[k] < 0 && drain[k] === i) pool += Math.max(0, this.oil[k] - 0.72)
      coated += Math.min(1, this.oil[k])
    }
    return { ml: amount * filmMl, pool: pool * filmMl, coverage: coated / oilCells[i].length }
  }
  wipe(x: number, z: number, force: number) {
    this.oilRevision++
    this.brush(x, z, 0.56, (k, w) => {
      const f = Math.max(0, 1 - w * force)
      this.oil[k] *= f
      const trace = this.trails.get(k)
      if (trace) {
        trace.wet *= f
        trace.length *= f
        if (trace.wet < 0.0001) this.trails.delete(k)
      }
      this.liquid[k] *= f
      this.crust[k] *= Math.max(0, 1 - (w * force) / (1 + this.heat[k] * 0.005))
      if (this.crust[k] < 0.00001) {
        this.crust[k] = 0
        this.heat[k] = 0
      }
    })
  }
  scoop(x: number, z: number, radius: number) {
    let liquid = 0,
      crust = 0
    this.brush(x, z, radius, (k, w) => {
      const f = Math.min(1, w * 2)
      const take =
        f * this.crust[k] * (0.8 + 0.2 * Math.min(1, this.oil[k])) * (this.heat[k] > 200 ? 0.35 : 1)
      crust += take
      liquid += f * this.liquid[k]
      this.crust[k] -= take
      this.liquid[k] *= 1 - f
    })
    return { liquid, crust }
  }
  // Sample connected cooked paths across the lip near the actual pick entry.
  // A cut or a break in the film removes the corresponding tether.
  anchored(i: number, angle: number) {
    let load = 0
    for (let j = -5; j <= 5; j++) {
      const a = angle + j * 0.092,
        c = Math.cos(a),
        s = Math.sin(a)
      let strength = 1
      const end = 1.18 / Math.max(Math.abs(c), Math.abs(s))
      for (let r = 1.025; r <= end; r += 0.064) {
        const k = cellAt(holeX(i) + r * c, holeZ(i) + r * s)
        strength = Math.min(strength, (this.crust[k] + 0.34 * this.liquid[k]) / 0.00031)
        if (strength < 0.025) break
      }
      load += strength
    }
    return load / 11
  }
  attached(i: number) {
    let n = 0
    for (const k of ringCells[i]) if (this.crust[k] > 0.00009 || this.liquid[k] > 0.00018) n++
    return n / ringCells[i].length
  }
  // Lift the connected skirt into the ball. A severed path or dry patch
  // stops the fold. Burned-on material adheres to the iron.
  fold(i: number, oil: number, from: number, to: number, angle: number, direction: number) {
    let mass = 0
    const x = holeX(i),
      z = holeZ(i)
    if (from === 0)
      for (let k = 0; k < count; k++)
        if (drain[k] === i) {
          mass += this.liquid[k] + this.crust[k]
          this.liquid[k] = this.crust[k] = this.heat[k] = 0
        }
    // The moving tip gathers the two flanks of the skin over the
    // first half-turn. A short lift only picks up a small sector.
    const begin = Math.floor(Math.min(2, from) * 32)
    const end = Math.floor(Math.min(2, to) * 32)
    for (let k = begin; k < end; k++) {
      const a = angle + (direction * (k % 2 ? -1 : 1) * Math.ceil(k / 2) * Math.PI) / 32
      const u = Math.cos(a),
        v = Math.sin(a)
      const limit = 1.18 / Math.max(Math.abs(u), Math.abs(v))
      for (let r = 0.97; r < limit + 0.018; r += 0.095) {
        const j = cellAt(x + u * r, z + v * r)
        if (drain[j] === i) continue
        if (this.crust[j] + this.liquid[j] < 0.000025) break
        const take = this.crust[j] * (0.59 + 0.31 * oil) * (this.heat[j] > 174 ? 0.44 : 1)
        mass += take + this.liquid[j]
        this.crust[j] -= take
        this.liquid[j] = 0
      }
    }
    this.revision++
    return mass
  }
  leave(i: number, severity: number) {
    for (const k of oilCells[i]) this.oil[k] *= 0.23
    this.oilRevision++
    for (const j of ringCells[i]) {
      if (grain[j] < 0.52 - severity * 0.26) continue
      this.crust[j] += (0.00013 + severity * 0.00051) * grain[j]
      this.heat[j] = Math.max(this.heat[j], 65 + grain[j] * 95)
    }
    this.soiled = true
    this.revision++
  }
  private flow(cups: Cup[], carried: number) {
    const b = this.liquid,
      delta = this.change
    for (let k = 0; k < count; k++) {
      if (!b[k]) continue
      const i = drain[k]
      if (i >= 0 && i !== carried) {
        const p = cups[i]
        const room = capacity(p) - p.amount
        if (room > 0) {
          const fill = Math.min(room, b[k])
          const old = p.amount
          p.amount += fill
          if (old && !p.turns) p.heat *= 1 - (0.42 * fill) / p.amount
          b[k] -= fill
        }
      }
      // A hot, partly set film resists slow motion. A fresh, deep pour
      // shears through that film and can still overtop the rim.
      const gel = this.crust[k] / (0.00012 + this.crust[k] + b[k])
      const free =
        b[k] - pin[k] * (1 + 1.7 * gel) * (1 - 0.39 * Math.min(1, this.oil[k])) * (edge[k] > 0.35 ? 3.2 : 1)
      if (free <= 0) continue
      const head = b[k] + slope[k] + this.crust[k] * 0.55
      // Four conservative, simultaneous fluxes. Never spend more than
      // one quarter of the free volume on any neighbour in one substep.
      const col = k % width
      for (let n = 0; n < 4; n++) {
        if ((n === 0 && !col) || (n === 1 && col === width - 1)) continue
        const j = k + (n === 0 ? -1 : n === 1 ? 1 : n === 2 ? -width : width)
        if (j < 0 || j >= count) continue
        const diff = head - (b[j] + slope[j] + this.crust[j] * 0.55)
        const drive = diff - (0.000007 + 0.000085 * gel)
        if (drive <= 0) continue
        const mobility = (0.62 + (0.38 * drive) / (0.00029 + drive)) / (1 + gel * 5.5)
        const move = Math.min(free * 0.245, drive * 0.223) * mobility
        delta[k] -= move
        delta[j] += move
      }
    }
    for (let k = 0; k < count; k++)
      if (delta[k]) {
        b[k] += delta[k]
        delta[k] = 0
      }
  }
  advance(cups: Cup[], dt: number, carried = -1) {
    if (!this.soiled) return
    // A narrow residue on the side records where a bead ran down.
    // It is a surface stain, not a second reservoir of liquid.
    for (const [k, trace] of this.trails) {
      const target = Math.min(1, 0.09 + trace.wet * (62 + 112 * grain[k]))
      trace.length = Math.min(target, trace.length + dt * (1.17 + 1.9 * grain[k]))
    }
    if (this.moving > 0) {
      for (let k = 0; k < 4; k++) this.flow(cups, carried)
      this.moving--
      this.revision++
    }
    if (++this.tick % 4 !== 0) return
    for (let k = 0; k < count; k++) {
      if (edge[k] > 0.27 || !(this.liquid[k] || this.crust[k])) continue
      this.heat[k] += dt * 4 * (drain[k] >= 0 ? 0.38 : 0.81 + 0.18 * grain[k])
      // Thin splashes dry sooner than thicker pools.
      const rate = Math.min(1, (dt * 4 * (0.084 + 0.05 * grain[k])) / (1 + this.liquid[k] * 550))
      const set = this.liquid[k] * rate
      this.liquid[k] -= set
      this.crust[k] += set
      if (this.liquid[k] < 0.000001) {
        this.crust[k] += this.liquid[k]
        this.liquid[k] = 0
      }
    }
    this.revision++
  }
}
