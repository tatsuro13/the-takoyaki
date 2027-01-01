import * as T from 'three/webgpu'
import { tray } from './griddle'
import { place, softShadow, vec } from './geometry'
import { boatSize, clamp, smooth, type Pan } from './simulation'
import type { Dumpling } from './food'

function slot(i: number) {
  return vec(((i % 4) - 1.5) * 2.01, 0.45, i < 4 ? -1 : 1)
}

function seat(group: T.Group, food: Dumpling) {
  const ball = place(group, new T.Mesh(food.ball.geometry.clone(), food.ball.material))
  const shadow = softShadow(group, 2.26, 2.26, -0.48, true)
  return { ball, shadow, from: vec(), size: 1, time: 0, end: vec() }
}

// The small boat at the cook's right holds a snapshot of each actual crust.
// A new batch can reuse the well without changing the balls already served.
export class SideBoat {
  root = tray()
  constructor() {
    this.root.visible = false
  }
  private seats: ReturnType<typeof seat>[] = []

  next(pan: Pan) {
    return this.root.localToWorld(slot((pan.served.length + pan.waiting.length) % boatSize))
  }

  land(food: Dumpling, pan: Pan, reduce: boolean) {
    const i = (pan.served.length + pan.waiting.length - 1) % boatSize
    const s = (this.seats[i] ??= seat(this.root, food))
    const g = s.ball.geometry
    for (const [name, attribute] of Object.entries(food.ball.geometry.attributes)) {
      const buffer = g.getAttribute(name) as T.BufferAttribute
      buffer.array.set(attribute.array)
      buffer.needsUpdate = true
    }
    g.computeBoundingSphere()
    s.ball.quaternion.copy(this.root.quaternion).invert()
    s.from.copy(food.root.position)
    this.root.worldToLocal(s.from)
    s.size = food.root.scale.x / this.root.scale.x
    s.end.copy(slot(i))
    s.shadow.position.set(s.end.x, -0.481, s.end.z)
    s.time = reduce ? 1 : 0
  }

  update(pan: Pan, dt: number) {
    const n = pan.served.length + pan.waiting.length
    const count = n ? ((n - 1) % boatSize) + 1 : 0
    for (const [i, s] of this.seats.entries()) {
      s.ball.visible = s.shadow.visible = i < count
      if (i >= count) continue
      const t = (s.time = clamp(s.time + dt / 0.26))
      const fall = clamp(t / 0.72)
      const bounce = Math.sin(Math.PI * clamp((t - 0.72) / 0.28)) * 0.105
      s.ball.position.lerpVectors(s.from, s.end, smooth(0, 0.72, t))
      s.ball.position.y = T.MathUtils.lerp(s.from.y, s.end.y, fall * fall) + bounce
      s.ball.scale.setScalar(T.MathUtils.lerp(s.size, 1, smooth(0, 0.72, t)))
      s.shadow.scale.setScalar(0.6 + 0.4 * fall)
    }
  }
}
