import * as T from 'three/webgpu'
import { vec, mesh, metal, TAU } from './geometry'
import { smooth, boatSize, paintLimit, type Paint, type Portion, type Pan } from './simulation'
import { aimHeight, slope } from './drizzle'
import { columns, rows, SauceFilm } from './sauce'
import {
  stainWidth as width,
  stainHeight as height,
  layerHeight,
  boatWidth,
  boatDepth,
  footprint,
  type Runoff,
  type Pool,
} from './runoff'

export class SauceMap {
  readonly pixels = new Uint8Array(4 * columns * rows * boatSize)
  readonly texture = new T.DataTexture(this.pixels, columns, rows * boatSize)
  constructor() {
    this.texture.wrapS = T.RepeatWrapping
    this.texture.minFilter = this.texture.magFilter = T.LinearFilter
    this.texture.needsUpdate = true
  }
}

// The flat part of the boat has its own film. Neighbouring splashes merge
// on the wood and the ball shadows can darken both the sauce and the grain.
export class BoatStains {
  private pixels = new Uint8Array(width * height * 4)
  readonly texture = new T.DataTexture(this.pixels, width, height)
  private pools = new Map<Pool, number>()
  private count = 0
  private last?: Paint
  constructor() {
    this.texture.minFilter = this.texture.magFilter = T.LinearFilter
    this.texture.needsUpdate = true
  }
  // Garnishes and cream deposited on a wet patch sit on its surface.
  lift(x: number, z: number) {
    const i = Math.floor((0.5 + x / boatWidth) * width)
    const j = Math.floor((0.5 + z / boatDepth) * height)
    const k = (i + j * width) * 4
    const h = (this.pixels[k] + this.pixels[k + 2]) / 255
    return h < 0.135 ? 0 : 0.003 + layerHeight * Math.sqrt(smooth(0.078, 0.67, h))
  }
  update(history: Paint[], flows: Runoff[], time: number, reduce: boolean) {
    let dirty = false
    if (this.last !== history[this.count - 1]) {
      this.count = 0
      this.last = undefined
      this.pixels.fill(0)
      this.pools.clear()
      dirty = true
    }
    for (; this.count < history.length; this.count++) {
      const d = (this.last = history[this.count])
      if (d.id !== -1) continue
      dirty = true
      const sauce = d.kind === 'sauce'
      const cx = (0.5 + d.x / boatWidth) * width - 0.5
      const cy = (0.5 + d.z / boatDepth) * height - 0.5
      const r =
        (width / boatWidth) *
        (sauce
          ? d.size * (0.332 + 0.048 * Math.sin(d.angle))
          : d.kind === 'bonito'
            ? d.size * 0.18
            : d.size + 0.03)
      for (let y = Math.max(0, Math.floor(cy - r)); y < height && y <= cy + r; y++) {
        for (let x = Math.max(0, Math.floor(cx - r)); x < width && x <= cx + r; x++) {
          const w = 1 - ((x - cx) ** 2 + (y - cy) ** 2) / (r * r)
          if (w <= 0) continue
          const k = 4 * (x + width * y)
          if (sauce) this.pixels[k] = Math.min(255, this.pixels[k] + Math.round(278 * d.size * w * w))
          else this.pixels[k + 1] = Math.max(this.pixels[k + 1], Math.round(136 * w * w))
        }
      }
    }
    // Sum smooth footprints into one height field. When their skirts
    // touch, neighbouring pools coalesce instead of overlapping as discs.
    let spread = false
    const now = reduce ? Infinity : time
    for (const flow of flows)
      for (const { pool } of flow.outlets) {
        if (!pool.volume) continue
        const radius = pool.radius(now)
        if (radius < (this.pools.get(pool) ?? 0) + 0.0005) continue
        this.pools.set(pool, radius)
        spread = true
      }
    if (spread) {
      dirty = true
      for (let i = 2; i < this.pixels.length; i += 4) this.pixels[i] = 0
      for (const flow of flows)
        for (const o of flow.outlets) {
          if (!o.pool.volume) continue
          const patch = footprint(o, now)
          const cx = (0.5 + patch.x / boatWidth) * width - 0.5
          const cy = (0.5 + patch.z / boatDepth) * height - 0.5
          const rx = (patch.rx * width) / boatWidth,
            rz = (patch.rz * height) / boatDepth
          // The grain pins the edge locally. Bound that deflection in
          // texels, so larger puddles keep a rounded meniscus.
          const warp = Math.min(0.048, 0.82 / rx)
          for (let y = Math.max(0, Math.floor(cy - 1.45 * rz)); y < height && y <= cy + 1.45 * rz; y++) {
            const bend = warp * Math.cos(0.26 * y + 0.06 * cx)
            for (let x = Math.max(0, Math.floor(cx - 1.45 * rx)); x < width && x <= cx + 1.45 * rx; x++) {
              const dx = (x - cx) / rx + bend
              const dy = (y - cy) / rz + warp * Math.sin(x * 0.24 + y * 0.13)
              const w = 1 - 0.55 * (dx * dx + dy * dy)
              if (w <= 0) continue
              const k = (x + width * y) * 4 + 2
              this.pixels[k] = Math.min(255, this.pixels[k] + Math.round(242 * w * w))
            }
          }
        }
    }
    if (dirty) this.texture.needsUpdate = true
  }
}

const grid = 12
const span = 10 * grid

// The food stops rotating in the boat. Bin its actual triangles once, then
// only test the triangles under each nozzle, including at the silhouette.
export class ServingSurface {
  private serving?: Portion
  private cells: number[][] = []
  private points: T.Vector3[] = []
  private indices: ArrayLike<number> = []
  private center = vec()
  private film?: SauceFilm
  private bind(p: Portion, ball: T.Mesh, radius: number, id: number) {
    if (p === this.serving) return false
    this.serving = p
    ball.updateWorldMatrix(true, false)
    const g = ball.geometry
    const n = g.attributes.position.count
    // The centre of an undersized ball sits lower in the boat.
    this.center.set(0, -0.87 * (1 - radius), 0).applyMatrix4(ball.matrixWorld)
    const ray = new T.Raycaster()
    const size = radius * ball.matrixWorld.getMaxScaleOnAxis()
    this.film = new SauceFilm(size, p.index, (x, y, z) => {
      // A new pendant starts on the actual baked triangle, including the
      // uneven crust of a small or only partially rounded ball.
      const direction = ray.ray.direction.set(x, y, z).normalize()
      ray.ray.origin.copy(this.center).addScaledVector(direction, 2 * size)
      direction.negate()
      return (
        ray.intersectObjects([ball], false)[0]?.point ?? this.center.clone().addScaledVector(direction, -size)
      )
    })
    this.points = Array.from({ length: n }, (_, i) =>
      vec().fromBufferAttribute(g.attributes.position, i).applyMatrix4(ball.matrixWorld)
    )
    const dir = g.attributes.serving ?? new T.BufferAttribute(new Float32Array(n * 4), 4)
    for (const [i, v] of this.points.entries())
      dir.setXYZW(i, v.x - this.center.x, v.y - this.center.y, v.z - this.center.z, id)
    dir.needsUpdate = true
    g.setAttribute('serving', dir)
    const projected = this.points.map((v) => ({
      x: Math.floor(v.x * grid),
      z: Math.floor((v.z + slope * (aimHeight - v.y)) * grid),
    }))
    this.indices = g.index!.array
    this.cells = []
    for (let i = 0; i < this.indices.length; i += 3) {
      const a = projected[this.indices[i]],
        b = projected[this.indices[i + 1]],
        c = projected[this.indices[i + 2]]
      for (let x = Math.min(a.x, b.x, c.x); x <= Math.max(a.x, b.x, c.x); x++)
        for (let z = Math.min(a.z, b.z, c.z); z <= Math.max(a.z, b.z, c.z); z++) {
          const key = x + span * z + span * 50
          ;(this.cells[key] ??= []).push(i)
        }
    }
    return true
  }
  clear() {
    this.film = undefined
    this.serving = undefined
  }
  height(x: number, z: number) {
    const cell = this.cells[Math.floor(x * grid) + span * Math.floor(z * grid) + span * 50]
    if (!cell) return -Infinity
    let height = -Infinity
    for (const i of cell) {
      const a = this.points[this.indices[i]],
        b = this.points[this.indices[i + 1]],
        c = this.points[this.indices[i + 2]]
      const u = b.x - a.x,
        v = c.x - a.x
      const s = b.z - a.z + slope * (a.y - b.y),
        t = c.z - a.z + slope * (a.y - c.y)
      const det = u * t - v * s
      if (Math.abs(det) < 1e-10) continue
      const dx = x - a.x,
        dz = z - a.z - slope * (aimHeight - a.y)
      const f = (dx * t - dz * v) / det,
        g = (dz * u - dx * s) / det
      if (f >= -1e-6 && g >= -1e-6 && f + g <= 1.000001)
        height = Math.max(height, a.y + f * (b.y - a.y) + g * (c.y - a.y))
    }
    return height
  }
  normal(p: T.Vector3) {
    return p.clone().sub(this.center).normalize()
  }
  glazeBall(pan: Pan, id: number, atlas: SauceMap, ball: T.Mesh, radius: number) {
    const fresh = this.bind(pan.served[id], ball, radius, id)
    if (this.film && (this.film.update(pan.paint, id, pan.finishTime) || fresh)) {
      this.film.write(atlas.pixels, 4 * id * columns * rows)
      atlas.texture.needsUpdate = true
    }
    return this.film!.runoff
  }
}

// Indexed rings form a single continuous strand. Runs split at a new
// squeeze, nozzle, ball boundary or discontinuity in depth.
const sides = 8
const capacity = paintLimit * sides * 3
const ivory = metal('#fff1cb', 0.24, 0)
const ribbon = ivory.clone()
ribbon.vertexColors = true
ribbon.side = T.DoubleSide
export class MayoLines {
  private geometry = new T.BufferGeometry()
  private position = new T.BufferAttribute(new Float32Array(capacity), 3).setUsage(T.DynamicDrawUsage)
  private normal = new T.BufferAttribute(new Float32Array(capacity), 3).setUsage(T.DynamicDrawUsage)
  private shade = new T.BufferAttribute(new Float32Array(capacity), 3).setUsage(T.DynamicDrawUsage)
  private index = new T.BufferAttribute(new Uint32Array(paintLimit * sides * 6), 1).setUsage(
    T.DynamicDrawUsage
  )
  private strand: T.Mesh
  private ends: T.InstancedMesh
  private last?: Paint
  private count = 0
  constructor(g: T.Group) {
    this.geometry.setAttribute('position', this.position)
    this.geometry.setAttribute('normal', this.normal)
    this.geometry.setAttribute('color', this.shade)
    this.geometry.setIndex(this.index)
    this.geometry.setDrawRange(0, 0)
    this.strand = mesh(g, this.geometry, ribbon)
    this.ends = new T.InstancedMesh(new T.SphereGeometry(1, 10, 7), ivory, paintLimit)
    this.strand.visible = this.ends.visible = false
    this.ends.count = 0
    this.ends.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.ends.setColorAt(0, new T.Color())
    g.add(this.ends)
    this.ends.frustumCulled = this.strand.frustumCulled = false
  }
  update(dots: Paint[]) {
    if (this.last === dots.at(-1) && this.count === dots.length) return
    if (this.count < dots.length && (!this.count || this.last === dots[this.count - 1])) {
      let changed = false
      for (let i = this.count; i < dots.length; i++)
        if (dots[i].kind === 'mayo') {
          changed = true
          break
        }
      if (!changed) {
        this.last = dots.at(-1)
        this.count = dots.length
        return
      }
    }
    this.last = dots.at(-1)
    this.count = dots.length
    let next = 0,
      indices = 0
    const prev = new Map<number, number>()
    const path: Paint[] = []
    const before: number[] = [],
      after: number[] = []
    for (const d of dots) {
      if (d.kind !== 'mayo') continue
      const i = path.length
      const k = prev.get(d.line)
      if (k !== undefined) {
        const q = path[k]
        if (q.id === d.id && (q.x - d.x) ** 2 + (q.y - d.y) ** 2 + (q.z - d.z) ** 2 < 0.27 ** 2) {
          before[i] = k
          after[k] = i
        }
      }
      prev.set(d.line, i)
      path.push(d)
    }
    const tangent = vec(),
      normal = vec(),
      side = vec(),
      center = vec()
    this.ends.count = 0
    const cap = new T.Matrix4()
    const up = vec(0, 1, 0),
      q = new T.Quaternion(),
      tint = new T.Color()
    const capScale = vec()
    // A stretched strand narrows over the rim. The last few rings taper to
    // the release point while a stationary squeeze keeps its full volume.
    const width = (i: number, links: number[]) => {
      for (let k = 0; k < 4; k++) {
        if (links[i] === undefined) return 0.45 + 0.55 * Math.sin((k * Math.PI) / 8)
        i = links[i]
      }
      return 1
    }
    for (let i = 0; i < path.length; i++) {
      const p = path[i],
        a = path[before[i]] ?? p,
        b = path[after[i]] ?? p
      normal.set(p.nx, p.ny, p.nz)
      const onBoat = p.id < 0
      const taper = a === b || p.size > 0.043 ? 1 : Math.min(width(i, before), width(i, after))
      const r = p.size * taper * (onBoat ? 0.82 : 1) * (0.98 + 0.035 * Math.sin(17 * p.x + 13 * p.z + p.line))
      const height = r * (onBoat ? 0.62 : 0.78)
      const light = onBoat ? 0.49 : 0.86 + 0.14 * Math.max(0, p.ny)
      center.set(p.x, p.y, p.z).addScaledVector(normal, (onBoat ? -0.001 : 0.002) + height * 0.47)
      if (p === a || p === b) {
        cap.compose(center, q.setFromUnitVectors(up, normal), capScale.set(r, height, r))
        this.ends.setMatrixAt(this.ends.count, cap)
        this.ends.setColorAt(this.ends.count++, tint.setScalar(light))
        if (a === b) continue
      }
      tangent.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize()
      side.crossVectors(tangent, normal).normalize()
      normal.crossVectors(side, tangent).normalize()
      for (let j = 0; j < sides; j++) {
        const u = Math.cos((TAU * j) / sides),
          v = Math.sin((TAU * j) / sides)
        const k = i * sides + j
        const dx = r * u,
          dy = height * v
        this.position.setXYZ(
          k,
          center.x + side.x * dx + normal.x * dy,
          center.y + side.y * dx + normal.y * dy,
          center.z + side.z * dx + normal.z * dy
        )
        const ny = (v * r) / height
        this.normal.setXYZ(
          k,
          side.x * u + normal.x * ny,
          side.y * u + normal.y * ny,
          side.z * u + normal.z * ny
        )
        const l = light * (0.72 + 0.28 * v)
        this.shade.setXYZ(k, l, l, l)
        next = k + 1
        if (a !== p) {
          const q = before[i] * sides + j,
            offset = j + 1 === sides ? 1 - sides : 1
          this.index.array.set([q, k, q + offset, q + offset, k, k + offset], indices)
          indices += 6
        }
      }
    }
    this.geometry.setDrawRange(0, indices)
    this.strand.visible = !!indices
    this.ends.visible = !!this.ends.count
    if (this.ends.count) {
      this.ends.instanceMatrix.needsUpdate = true
      this.ends.instanceColor!.needsUpdate = true
    }
    for (const attr of [this.index, this.position, this.normal, this.shade]) {
      if (!indices) continue
      attr.clearUpdateRanges()
      attr.addUpdateRange(0, attr === this.index ? indices : next * 3)
      attr.needsUpdate = true
    }
  }
}
