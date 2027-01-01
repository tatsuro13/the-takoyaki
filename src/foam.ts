import * as T from 'three/webgpu'
import { bubbleStage, topSkin } from './boil'
import { geometry, place, random, TAU, vec } from './geometry'
import { skin, smooth, type Portion } from './simulation'
import { deform, type Pose } from './surface'

// A thin cap, a dark vent left in the setting skin and the expanding
// lip of a burst. Colours on the rings supply small-scale occlusion.
const dome = new T.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.19,
  color: '#e2c69b',
  side: T.DoubleSide,
})
const hole = new T.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.38,
  color: '#eac893',
  side: T.DoubleSide,
})
const capMesh = geometry(16, 8, (u, v) => {
  const a = u * TAU,
    r = Math.sin(v * Math.PI * 0.5)
  return [
    r * Math.cos(a),
    Math.cos(v * Math.PI * 0.5) ** 1.55 - 0.12,
    r * Math.sin(a),
    u,
    v,
    1 - 0.29 * v ** 3,
  ]
})
const mouthMesh = geometry(16, 10, (u, v) => {
  const a = u * TAU
  const edge = Math.exp(-(((v - 0.71) / 0.15) ** 2))
  return [
    Math.cos(a) * v,
    0.04 + 0.26 * edge,
    Math.sin(a) * v,
    u,
    v,
    0.086 + 0.84 * smooth(0.35, 0.75, v) + 0.18 * edge,
  ]
})
const rimMesh = new T.TorusGeometry(1, 0.055, 5, 18)
const rimMaterial = new T.MeshStandardMaterial({ color: '#e7c58d', roughness: 0.24 })

export class Foam {
  root = new T.Group()
  private point = vec()
  private matrix = new T.Matrix4()
  private tilt = new T.Matrix4()
  private axis = vec(0, 1, 0)
  private normal = vec()
  private rotation = new T.Quaternion()
  private cap = place(this.root, new T.InstancedMesh(capMesh, dome, 64))
  private mouth = place(this.root, new T.InstancedMesh(mouthMesh, hole, 64))
  private wave = place(this.root, new T.InstancedMesh(rimMesh, rimMaterial, 64))
  private data
  constructor(parent: T.Group, index: number) {
    const rnd = random(31415 + index * 733)
    this.data = Array.from({ length: 54 }, (_, j) => {
      const a = TAU * rnd()
      const r = j < 19 ? 0.775 + 0.155 * rnd() : Math.sqrt(rnd()) * 0.846
      return {
        x: r * Math.cos(a),
        z: r * Math.sin(a),
        seed: rnd(),
        rate: 0.39 + 0.73 * rnd(),
        radius: j < 19 ? 0.028 + 0.038 * rnd() : 0.043 + 0.117 * rnd() ** 2,
        lean: 0.85 + 0.28 * rnd(),
        edge: j < 19,
      }
    })
    for (const m of [this.cap, this.mouth, this.wave]) {
      m.frustumCulled = false
      m.instanceMatrix.setUsage(T.DynamicDrawUsage)
    }
    parent.add(this.root)
  }
  update(p: Portion, f: Pose, reduce: boolean) {
    const b = p.boil,
      activity = b.activity
    const pores = smooth(84, 162, p.heat) * (1 - smooth(0.05, 0.91, p.turns))
    this.root.visible = p.amount > 0.08 && (activity > 0.035 || pores > 0.035)
    if (!this.root.visible) return
    this.cap.count = this.mouth.count = this.wave.count = 0
    for (const site of this.data) {
      const u = site.seed + (reduce ? 0 : b.clock * site.rate)
      const cycle = Math.floor(u)
      const a = u - cycle
      const local = site.edge ? Math.pow(activity, 0.54) : activity
      const size = site.radius * (0.8 + 0.19 * Math.sin(cycle * 4 + site.seed * 57))
      const r = size * local
      const state = bubbleStage(a)
      const vent = site.seed < 0.44 ? pores * 0.46 : 0
      const mouth = size * Math.max(local * state.opening * 0.87, vent)
      const cap = r * state.cap
      if (cap < 0.008 && mouth < 0.009 && state.wave * r < 0.004) continue
      const x = site.x * f.xScale,
        z = site.z * f.xScale
      const height = topSkin(p, site.x, Math.sqrt(1 - site.x ** 2 - site.z ** 2), site.z, skin(p))
      const pt = deform(f, x, f.surface + height, z, 1, this.point)
      this.normal
        .set(2 * site.x * b.puff - f.wave * f.d.waveX, 1, 2 * site.z * b.puff - f.wave * f.d.waveZ)
        .normalize()
      this.tilt.makeRotationFromQuaternion(this.rotation.setFromUnitVectors(this.axis, this.normal))
      const insert = (m: T.InstancedMesh, s: number, h: number, offset: number) => {
        this.matrix.makeRotationY(site.seed * TAU)
        this.matrix.premultiply(this.tilt).scale(this.scale.set(s * site.lean, h, s))
        this.matrix.setPosition(pt.x, pt.y + offset, pt.z)
        m.setMatrixAt(m.count++, this.matrix)
      }
      if (cap > 0.008) insert(this.cap, cap, cap * (0.43 + 0.24 * state.cap), 0.001)
      if (mouth > 0.009 && cap < 0.013) insert(this.mouth, mouth, mouth, 0.006)
      if (!reduce && state.wave * r > 0.004) {
        const s = r * (0.7 + 4 * (a - 0.58))
        this.matrix.makeRotationX(Math.PI / 2)
        this.matrix.premultiply(this.tilt).scale(this.scale.set(s, s, 2.4 * r * state.wave))
        this.matrix.setPosition(pt.x, pt.y + 0.008 * state.wave, pt.z)
        this.wave.setMatrixAt(this.wave.count++, this.matrix)
      }
    }
    for (const m of [this.cap, this.mouth, this.wave]) {
      m.visible = !!m.count
      if (m.count) m.instanceMatrix.needsUpdate = true
    }
  }
  private scale = vec()
}
