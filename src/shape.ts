import * as T from 'three/webgpu'
import { geometry, mesh, TAU, vec } from './geometry'
import { clamp, smooth } from './simulation'
import { deform, pinHeight, type Pose } from './surface'

export function batterMaterial(center: T.Texture) {
  return new T.MeshStandardMaterial({
    color: '#eed9b0',
    map: center,
    bumpMap: center,
    bumpScale: 0.06,
    roughness: 0.28,
    side: T.DoubleSide,
    vertexColors: true,
  })
}
const membrane = new T.MeshStandardMaterial({
  color: '#edce94',
  roughness: 0.32,
  side: T.DoubleSide,
  vertexColors: true,
})

// A smooth lower pool fills the space vacated by the turning shell. The
// attached lip thins and sags before the remaining end falls back down.
export class Fold {
  readonly pool: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  readonly flap: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  private start = vec()
  constructor(root: T.Group, batter: T.MeshStandardMaterial) {
    this.pool = mesh(
      root,
      geometry(52, 8, (u, v) => [
        v * Math.cos(u * TAU),
        0,
        v * Math.sin(u * TAU),
        0.5 + 0.48 * v * Math.cos(u * TAU),
        0.5 + 0.48 * v * Math.sin(u * TAU),
      ]),
      batter
    )
    this.flap = mesh(
      root,
      geometry(14, 22, (u, v) => [
        u,
        v,
        0,
        u,
        v,
        0.87 + 0.09 * Math.sin(13 * u + 4 * v) + 0.063 * Math.cos(21 * v + 11 * u),
      ]),
      membrane
    )
    this.flap.frustumCulled = this.pool.frustumCulled = false
  }
  update(f: Pose, plate: boolean) {
    const { p, d, liquid, tack } = f
    const section = smooth(0.035, 0.43, p.turns) * (1 - smooth(1.06, 1.93, p.turns))
    this.pool.visible = !plate && section > 0.01 && p.amount > 0.17
    if (this.pool.visible) {
      const geo = this.pool.geometry
      const { position: attr, color } = geo.attributes
      const base = f.surface - 0.039 - 0.29 * (1 - section) - 0.09 * (1 - liquid)
      const radius = 0.973 * Math.sqrt(Math.max(0.03, 1 - (base / 0.93) ** 2))
      for (let i = 0; i < attr.count; i++) {
        const u = ((i % 53) / 52) * TAU,
          v = Math.floor(i / 53) / 8
        const x = radius * v * Math.cos(u),
          z = radius * v * Math.sin(u)
        const wobble = Math.sin(8 * x + 7 * z + p.index) * Math.cos(13 * z)
        const height = base + 0.043 * v ** 5 + 0.022 * wobble + 0.73 * f.wave * (d.waveX * x + d.waveZ * z)
        const shadow = smooth(-0.48, 0.15, d.basis[1] * x + d.basis[7] * z)
        const shade = 0.77 + 0.18 * shadow - 0.31 * v ** 6 + 0.043 * wobble
        color.setXYZ(i, shade, shade * (1 - 0.075 * v ** 4), shade * (1 - 0.16 * v ** 4))
        attr.setXYZ(i, x, height, z)
      }
      color.needsUpdate = attr.needsUpdate = true
      geo.computeVertexNormals()
      geo.computeBoundingSphere()
    }
    this.flap.visible =
      !plate && (d.bridge > 0.02 || d.recoil > 0.04 || (d.peeling && !d.torn && f.shoulder > 0.026))
    if (!this.flap.visible) return
    const geo = this.flap.geometry
    const pos = geo.attributes.position
    const c = Math.cos(d.anchor),
      s = Math.sin(d.anchor)
    const x0 = c * Math.min(1.028, f.xScale + 0.059),
      z0 = s * Math.min(1.028, f.xScale + 0.059)
    const y0 = Math.min(0.055, f.surface + 0.028)
    const start = deform(f, c * f.xScale * 0.92, f.surface, s * f.xScale * 0.92, 1, this.start)
    const follow = d.engaged ? 0.33 : 0.86
    const torn = d.torn
    const fall = torn ? 1 - d.recoil : d.detached
    const x1 = torn ? d.scarX : start.x * (1 - follow) + d.x * follow,
      z1 = torn ? d.scarZ : start.z * (1 - follow) + d.z * follow
    const y1 = Math.max(start.y, pinHeight(f) + 0.008, y0 + 0.31 * d.recoil)
    const span = Math.hypot(x1 - x0, y1 - y0, z1 - z0)
    const width =
      (0.235 + 0.11 * tack) *
      (d.engaged ? 0.63 + 0.37 * d.bridge : 1) *
      (1 - 0.62 * fall) *
      clamp(1.27 - 0.53 * span, 0.32, 1)
    for (let i = 0; i < pos.count; i++) {
      const side = (i % 15) / 7 - 1,
        t = Math.floor(i / 15) / 22
      const curve = 4 * t * (1 - t)
      const draw = t * (1 - fall * 0.79)
      const pinch = 1 - curve * (0.14 + 0.52 * clamp(span * 0.9))
      const across = side * width * pinch * (1 + 0.11 * Math.sin(t * 17 + side * 3))
      const sag = curve * (0.053 + 0.15 * liquid) * Math.min(1, span)
      const crease =
        (0.029 * Math.sin(11 * side + 6 * t) + 0.018 * Math.cos(21 * side - 4 * t)) * curve * (1 - fall)
      const y = y0 + draw * (y1 - y0) - sag + crease + curve * 0.046 * (1 - side * side)
      pos.setXYZ(i, x0 + (x1 - x0) * draw - s * across, y, z0 + (z1 - z0) * draw + c * across)
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
  }
}
