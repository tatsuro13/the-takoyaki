import * as T from 'three/webgpu'
import { clamp, smooth } from './simulation'
import { Strands } from './streams'
import { dropRadius, dropY, floorY, offset, sag, wetTip, type Outlet, type Runoff } from './runoff'

const sauce = new T.MeshPhysicalMaterial({
  color: '#431000',
  roughness: 0.15,
  ior: 1.355,
  specularColor: new T.Color('#ffe0aa'),
})

// All hanging drops share a dynamic surface. Once detached, the rounder
// falling drops and the small domes at impact share an instanced sphere.
export class SauceDrops {
  readonly root = new T.Group()
  private tips = new Strands(this.root, sauce, 176)
  private beads = new T.InstancedMesh(new T.SphereGeometry(1, 18, 12), sauce, 384)
  private matrix = new T.Matrix4()
  constructor() {
    this.beads.frustumCulled = false
    this.beads.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.root.add(this.beads)
  }
  private bead(x: number, y: number, z: number, w: number, h: number) {
    if (this.beads.count >= this.beads.instanceMatrix.count) return
    this.matrix.makeScale(w, h, w).setPosition(x, y, z)
    this.beads.setMatrixAt(this.beads.count++, this.matrix)
  }
  private hang(o: Outlet, time: number, reduce: boolean) {
    const r = dropRadius(wetTip(o)) * smooth(0, 0.49, o.volume / o.limit)
    if (r < 0.014) return
    const full = clamp(o.volume / o.limit)
    const stretch = Number.isFinite(o.due) && !reduce ? smooth(o.start, o.due, time) : 0
    const { x, y, z } = o.anchor
    const short = r * (0.25 + 0.68 * full)
    const length = short + (sag(o, r) - short) * stretch
    const lift = r * 0.28
    this.tips.path((u, p) => {
      const down = (length + r + lift) * u - lift
      const out = offset * clamp(full) * smooth(0, 0.65, u) - r * 0.15 * (1 - u) ** 3
      p.set(x + out * o.dx, y - down, z + out * o.dz)
      const d = (down - length) / r
      // The upper shoulder recoils into the crust as the waist narrows.
      if (d >= 0) return r * Math.sqrt(Math.max(0, 1 - d * d))
      const taper = Math.exp(-0.88 * d * d)
      const neck = 0.34 - 0.31 * stretch + 0.52 * (1 - u) ** 7
      return r * (neck + (1 - neck) * taper)
    })
  }
  update(flows: Runoff[], time: number, reduce: boolean) {
    this.tips.count = this.beads.count = 0
    for (const flow of flows) {
      for (const o of flow.outlets) {
        this.hang(o, time, reduce)
        const age = time - o.pool.last
        if (!reduce && age < 0.19) {
          const r = o.pool.lastDrop,
            t = 1 - (1 - age / 0.19) ** 3
          this.bead(
            o.anchor.x + offset * o.dx,
            floorY + r * (1 - t),
            o.anchor.z + offset * o.dz,
            r * (1 + 0.8 * t),
            r * (1 - t)
          )
        }
      }
      if (!reduce)
        for (const d of flow.falling) {
          const k = 1 + 0.31 * (1 - smooth(d.released, d.lands, time)) ** 3
          this.bead(d.x, dropY(d, time), d.z, d.radius / Math.sqrt(k), d.radius * k)
        }
    }
    this.tips.finish()
    this.beads.visible = !!this.beads.count
    if (this.beads.count) this.beads.instanceMatrix.needsUpdate = true
  }
}
