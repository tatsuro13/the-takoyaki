import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three/webgpu'
import { PickSurface } from '../src/pick-surface.ts'

test('変形した焼き皮でも帯ごとの判定と全三角形の判定が同じ位置を返す', () => {
  const g = new T.SphereGeometry(1, 32, 22)
  const mesh = new T.Mesh(g)
  mesh.position.set(1.2, -0.3, 0.7)
  mesh.updateWorldMatrix(true, false)
  const picker = new PickSurface()
  const rc = new T.Raycaster()
  rc.ray.origin.set(0, 20, 21)
  const pos = g.attributes.position
  for (const displacement of [0, 0.45]) {
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k),
        y = pos.getY(k),
        z = pos.getZ(k)
      pos.setXYZ(k, x + displacement * (1 + y), y + displacement * z, z)
    }
    pos.needsUpdate = true
    g.computeBoundingSphere()
    for (let i = -6; i <= 9; i++) {
      for (let j = -7; j <= 7; j++) {
        rc.ray.direction
          .copy(mesh.position)
          .add(new T.Vector3(i * 0.19, 0, j * 0.23))
          .sub(rc.ray.origin)
          .normalize()
        const expected = rc.intersectObjects([mesh], false)[0]?.point
        const hit = picker.intersect(rc.ray, mesh, true)
        if (!expected) assert.equal(hit, undefined)
        else assert.ok(hit && hit.distanceTo(expected) < 1e-8)
      }
    }
  }
})
