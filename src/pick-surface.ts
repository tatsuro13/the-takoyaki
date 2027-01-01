import * as T from 'three/webgpu'

// A fast drag can cross a whole row between two pointer events. Test the
// same baked triangles at each sample, reusing bounds for short strips of
// neighbouring triangles until that surface is deformed again.
const strip = 12 * 6
type Bounds = { version: number; boxes: T.Box3[] }

export class PickSurface {
  private cache = new WeakMap<T.BufferGeometry, Bounds>()
  private inverse = new T.Matrix4()
  private local = new T.Ray()
  private a = new T.Vector3()
  private b = new T.Vector3()
  private c = new T.Vector3()
  private point = new T.Vector3()
  private nearest = new T.Vector3()

  // All pickable surfaces are indexed grids from geometry(). The shell
  // is front-facing and the folded skin and liquid are double-sided.
  intersect(ray: T.Ray, mesh: T.Mesh, frontOnly: boolean) {
    const g = mesh.geometry
    const local = this.local.copy(ray).applyMatrix4(this.inverse.copy(mesh.matrixWorld).invert())
    if (!g.boundingSphere || !local.intersectsSphere(g.boundingSphere)) return
    const position = g.attributes.position as T.BufferAttribute
    const index = g.index!.array
    let bounds = this.cache.get(g)
    if (!bounds) {
      const boxes = Array.from({ length: Math.ceil(index.length / strip) }, () => new T.Box3())
      this.cache.set(g, (bounds = { version: -1, boxes }))
    }
    const dirty = bounds.version !== position.version
    bounds.version = position.version
    let best = Infinity
    for (let i = 0; i < bounds.boxes.length; i++) {
      const box = bounds.boxes[i]
      const start = i * strip,
        end = Math.min(start + strip, index.length)
      if (dirty) {
        box.makeEmpty()
        for (let j = start; j < end; j++) box.expandByPoint(this.a.fromBufferAttribute(position, index[j]))
      }
      if (!local.intersectsBox(box)) continue
      for (let j = start; j < end; j += 3) {
        this.a.fromBufferAttribute(position, index[j])
        this.b.fromBufferAttribute(position, index[j + 1])
        this.c.fromBufferAttribute(position, index[j + 2])
        if (!local.intersectTriangle(this.a, this.b, this.c, frontOnly, this.point)) continue
        const distance = local.origin.distanceToSquared(this.point)
        if (distance >= best) continue
        best = distance
        this.nearest.copy(this.point)
      }
    }
    if (best < Infinity) return this.nearest.clone().applyMatrix4(mesh.matrixWorld)
  }
}
