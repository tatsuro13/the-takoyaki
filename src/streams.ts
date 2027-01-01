import * as T from 'three/webgpu'
import { vec, mesh, place, TAU } from './geometry'
import { clamp, smooth } from './simulation'
import type { BatterFlow, Thread, Parcel } from './flow'

const sides = 12,
  steps = 32
const stride = (steps + 1) * sides
const batter = new T.MeshStandardMaterial({
  color: '#ecd9b3',
  roughness: 0.185,
  metalness: 0.012,
  side: T.DoubleSide,
})
const cross = Array.from({ length: sides }, (_, j) => [
  Math.cos((j * TAU) / sides),
  Math.sin((j * TAU) / sides),
])
const up = vec(0, 1, 0)

// Keep all variable-radius filaments in a single indexed mesh. The local
// frame follows the spine so the reflection stays continuous as it bends.
export class Strands {
  private geom = new T.BufferGeometry()
  private position: T.BufferAttribute
  private normal: T.BufferAttribute
  private centers = Array.from({ length: steps + 1 }, () => vec())
  private radii = new Float32Array(steps + 1)
  private tangent = vec()
  private u = vec()
  private v = vec()
  private body: T.Mesh
  count = 0
  constructor(
    root: T.Group,
    material: T.Material = batter,
    private paths = 18
  ) {
    this.position = new T.BufferAttribute(new Float32Array(stride * paths * 3), 3).setUsage(
      T.DynamicDrawUsage
    )
    this.normal = new T.BufferAttribute(new Float32Array(stride * paths * 3), 3).setUsage(T.DynamicDrawUsage)
    const indices: number[] = []
    for (let k = 0; k < paths; k++)
      for (let j = 0; j < steps; j++)
        for (let i = 0; i < sides; i++) {
          const a = k * stride + j * sides + i,
            b = k * stride + j * sides + ((i + 1) % sides)
          indices.push(a, b, a + sides, b, b + sides, a + sides)
        }
    this.geom.setIndex(indices)
    this.geom.setAttribute('position', this.position)
    this.geom.setAttribute('normal', this.normal)
    this.body = mesh(root, this.geom, material)
    this.body.frustumCulled = false
  }
  path(profile: (t: number, out: T.Vector3) => number) {
    if (this.count >= this.paths) return
    const pts = this.centers,
      r = this.radii,
      tan = this.tangent,
      u = this.u,
      v = this.v
    for (let j = 0; j <= steps; j++) r[j] = profile(j / steps, pts[j])
    let index = this.count++ * stride
    u.set(1, 0, 0)
    for (let j = 0; j <= steps; j++) {
      const a = Math.max(0, j - 1),
        b = Math.min(steps, j + 1)
      tan.subVectors(pts[b], pts[a])
      const ds = tan.length()
      if (ds < 1e-6) tan.set(0, -1, 0)
      else tan.multiplyScalar(1 / ds)
      if (Math.abs(tan.dot(u)) > 0.984) Math.abs(tan.z) > 0.95 ? u.set(0, 1, 0) : u.set(0, 0, 1)
      v.crossVectors(tan, u).normalize()
      u.crossVectors(v, tan)
      const q = pts[j]
      const slope = (r[b] - r[a]) / Math.max(0.001, ds),
        scale = 1 / Math.hypot(1, slope)
      for (const [c, s] of cross) {
        const x = c * u.x + s * v.x,
          y = c * u.y + s * v.y,
          z = c * u.z + s * v.z
        this.position.setXYZ(index, q.x + r[j] * x, q.y + r[j] * y, q.z + r[j] * z)
        this.normal.setXYZ(
          index++,
          (x - tan.x * slope) * scale,
          (y - tan.y * slope) * scale,
          (z - tan.z * slope) * scale
        )
      }
    }
  }
  finish() {
    this.body.visible = this.count > 0
    if (!this.count) return
    this.geom.setDrawRange(0, this.count * steps * sides * 6)
    for (const attr of [this.position, this.normal]) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(0, this.count * stride * 3)
      attr.needsUpdate = true
    }
  }
}

export class Streams {
  root = new T.Group()
  private strands = new Strands(this.root)
  private beads = place(this.root, new T.InstancedMesh(new T.SphereGeometry(1, 18, 12), batter, 128))
  private waves = place(this.root, new T.InstancedMesh(new T.TorusGeometry(1, 0.083, 7, 32), batter, 24))
  private m = new T.Object3D()
  private axis = vec()
  constructor() {
    for (const m of [this.beads, this.waves]) {
      m.frustumCulled = false
      m.instanceMatrix.setUsage(T.DynamicDrawUsage)
    }
  }
  private dot(x: number, y: number, z: number, r: number, stretch = 1, vx = 0, vy = 1, vz = 0) {
    if (this.beads.count >= 128 || r < 0.001) return
    const o = this.m,
      w = r / Math.sqrt(stretch)
    o.position.set(x, y, z)
    o.scale.set(w, r * stretch, w)
    o.quaternion.setFromUnitVectors(up, this.axis.set(vx, vy, vz).normalize())
    o.updateMatrix()
    this.beads.setMatrixAt(this.beads.count++, o.matrix)
  }
  private thread(b: Thread) {
    const { top, foot, bead, tack, radius: r } = b
    if (!r) return
    const spout = b.pendant
    const pinch = smooth(0, b.breakTime, b.split)
    const drop = r * (0.44 + 0.15 * clamp(b.neck) + 0.29 * pinch)
    // Material collects below a thinning neck, not at its midpoint.
    const length = top.distance(bead)
    if (length > 0.015)
      this.strands.path((t, out) => {
        const side = t * t * (2 - t)
        out.set(
          top.x + (bead.x - top.x) * side,
          top.y + (bead.y - top.y) * t,
          top.z + (bead.z - top.z) * side
        )
        const narrow = Math.exp(-((t - 0.36) ** 2) / 0.056)
        const cap = 0.12 + 0.25 * (1 - pinch) + 0.12 * (1 - t) ** 6 + 0.33 * t ** 4
        return r * cap * (1 - 0.994 * pinch * narrow) * clamp(0.46 / length, 0.44, 1)
      })
    this.dot(top.x, top.y, top.z, r * (spout ? 0.59 : 0.43), 0.96)
    this.dot(bead.x, bead.y, bead.z, drop, 1.23 + 0.21 * pinch)
    if (spout) return
    const span = bead.distance(foot)
    const recoil = smooth(0, 0.109, b.split)
    if (span < 0.018 || recoil >= 1) return
    const thin = clamp(b.neck)
    const thickness = r * clamp(0.28 / Math.sqrt(0.42 + span), 0.16, 0.44) * (1 - 0.43 * thin)
    const sag = clamp(0.035 * span + 0.15 * Math.hypot(foot.x - bead.x, foot.z - bead.z), 0, 0.205)
    const neck = 0.55 - 0.16 * tack
    // Once the neck breaks, both ends contract back into their own pools.
    const leg = (a: number, end: number) =>
      this.strands.path((t, out) => {
        const u = a + (end - a) * t,
          w = 4 * u * (1 - u)
        const curve = u * u * (2.6 - 1.6 * u)
        const drag = w * 0.011 * (1 - recoil)
        out.set(
          bead.x + (foot.x - bead.x) * curve - b.velocity.x * drag,
          bead.y + (foot.y - bead.y) * u - w * sag,
          bead.z + (foot.z - bead.z) * curve - b.velocity.z * drag
        )
        const pinch = 1 - 0.99 * thin ** 2 * Math.exp(-((u - neck) ** 2) / 0.032)
        const rim = r * (0.28 * (1 - u) ** 8 + 0.65 * u ** 10)
        return (thickness * pinch + rim) * (b.split ? smooth(0, 0.21, a ? t : 1 - t) : 1)
      })
    if (!b.split) leg(0, 1)
    else {
      if (recoil < 0.94) leg(0, neck * (1 - recoil))
      leg(neck + (1 - neck) * recoil, 1)
    }
    this.dot(foot.x, foot.y, foot.z, r * 0.95 * (1 - 0.72 * recoil), 0.43)
  }
  private jet(points: Parcel[], start: number, end: number, flowing: boolean) {
    const a = points[start],
      b = points[end]
    if (a === b) {
      this.dot(a.x, a.y, a.z, Math.cbrt(0.5 * a.volume), 1.4)
      return
    }
    this.strands.path((t, out) => {
      const k = start + (end - start) * t,
        i = Math.floor(k)
      const p = points[i],
        q = points[Math.min(i + 1, end)],
        f = k - i
      const head = flowing ? 0.066 * t ** 8 : 0
      out.set(p.x + (q.x - p.x) * f, p.y + (q.y - p.y) * f + head, p.z + (q.z - p.z) * f)
      // A faster, longer jet has a smaller cross section. A stopped
      // stream narrows to a point at the last parcel leaving the spout.
      const width = 0.131 * Math.sqrt(5.3 / Math.max(4, -p.vy))
      return width * (1 + 0.11 * (1 - t) ** 5) * (flowing ? 1 : 0.07 + 0.93 * smooth(0, 0.36, 1 - t))
    })
    this.dot(a.x, a.y, a.z, 0.098, 1.17)
    if (flowing) this.dot(b.x, b.y, b.z, 0.118, 1.25)
  }
  update(flow: BatterFlow, reduce: boolean) {
    this.strands.count = this.beads.count = this.waves.count = 0
    for (const b of flow.threads) this.thread(b)
    const p = flow.falling
    for (let i = 0; i < p.length; i++) {
      const b = p[i]
      if (b.age < 0) continue
      if (b.jet) {
        let end = i
        while (
          end + 1 < p.length &&
          p[end + 1].jet === b.jet &&
          p[end + 1].age >= 0 &&
          p[end].distance(p[end + 1]) < 0.53
        )
          end++
        this.jet(p, i, end, flow.pouring && p[end].age < 0.038)
        i = end
      } else {
        const r = Math.cbrt(b.volume * 0.5)
        this.dot(b.x, b.y, b.z, r, 1 + 0.43 * Math.exp(-b.age * 12), b.vx, b.vy, b.vz)
      }
    }
    for (const s of flow.impacts) {
      const a = s.age / 0.235
      if (this.waves.count >= 24) break
      const o = this.m
      const size = s.size * (0.54 + 1.75 * Math.sqrt(a))
      o.rotation.set(Math.PI / 2, 0, 0)
      o.position.set(s.x, s.y + 0.02 - 0.07 * a ** 2, s.z)
      o.scale.set(size, size, 0.24 * (1 - a))
      o.updateMatrix()
      this.waves.setMatrixAt(this.waves.count++, o.matrix)
      this.dot(s.x, s.y, s.z, s.size * 1.12 * (1 - a), 0.44)
      if (!reduce)
        for (let j = 0; j < 3; j++) {
          const angle = j * 2.09 + s.x * 7 + s.z * 13
          const d = size * (0.55 + j * 0.25)
          this.dot(
            s.x + d * Math.cos(angle),
            s.y + (1.07 - 0.21 * j) * a * (1 - a),
            s.z + d * Math.sin(angle),
            s.size * 0.19 * (1 - a),
            1.25
          )
        }
    }
    this.strands.finish()
    for (const m of [this.beads, this.waves]) {
      m.visible = m.count > 0
      if (m.count) m.instanceMatrix.needsUpdate = true
    }
  }
}
