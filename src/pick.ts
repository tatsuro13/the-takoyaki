import { holeX, holeZ } from './iron.ts'
import { pose } from './surface.ts'
import { canHook, canLift, smooth, type Pan, type Portion } from './simulation.ts'

type Flat = { x: number; z: number }
type Point = Flat & { y: number }

// The camera ray chooses the visible patch. Measure torque around that well,
// not around the point where the ray would hit the iron behind the patch.
// Freeze this frame on entry so lift and wobble cannot move a stationary hand.
export function gripFrame(p: Portion, eye: Point, reduce = false) {
  const f = pose(p, false, reduce)
  const y = f.lift - f.sink + (1 - f.shaped) * Math.min(0, f.surface)
  const scale = (eye.y - y) / eye.y
  return {
    id: p.index,
    x: eye.x + (holeX(p.index) + f.tx - eye.x) / scale,
    z: eye.z + (holeZ(p.index) + f.tz - eye.z) / scale,
    scale: scale / Math.max(0.48, f.xScale),
  }
}
export type GripFrame = ReturnType<typeof gripFrame>

export function leverAt(frame: GripFrame, plane: Flat, onSkin: boolean) {
  let x = (plane.x - frame.x) * frame.scale,
    z = (plane.z - frame.z) * frame.scale
  const r = Math.hypot(x, z)
  // On the far slope of a round ball the visible silhouette extends beyond
  // the opening. Keep that point on the rim, preserving its angular direction.
  if (onSkin && r > 1) {
    x /= r
    z /= r
  }
  return { x: holeX(frame.id) + x, z: holeZ(frame.id) + z }
}

export function pickContact(plane: Flat, point: Point, frame?: GripFrame) {
  const id = frame?.id ?? -1
  const anchor = frame ? leverAt(frame, plane, true) : plane
  const rim = !!frame && canHook(id, anchor.x, anchor.z)
  return { id, point, anchor, rim, frame }
}

export type PickContact = ReturnType<typeof pickContact>

// A second tip only shares the load across the same shell. Two touches
// close to one another or on adjacent wells can't create a lever.
export function opposition(hit: PickContact, other?: PickContact) {
  if (!hit.rim || !other?.rim || hit.id !== other.id) return 0
  const x = holeX(hit.id),
    z = holeZ(hit.id)
  const ax = hit.anchor.x - x,
    az = hit.anchor.z - z
  const bx = other.anchor.x - x,
    bz = other.anchor.z - z
  const cosine = -(ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz))
  return smooth(0.18, 0.96, cosine) * smooth(0.35, 0.73, Math.hypot(bx, bz))
}

export type Grasp = { id: number; x: number; z: number }
const gripDelay = 340

export class PickDrag {
  paired = true
  pinned?: Flat
  lookup?: (plane: Flat) => PickContact
  private grip?: PickContact
  support?: PickContact
  preview?: Grasp
  carrying?: Grasp
  private waiting = false

  // During a sweep, never shift the other tip to the trailing edge
  // of a ball that has already slipped off the pick.
  otherTip(pan: Pan, hover?: PickContact) {
    return pan.picked >= 0 ? this.support : this.partner(hover)
  }

  private partner(hit?: PickContact) {
    if (!this.paired || !this.lookup) return
    if (this.pinned) return this.lookup(this.pinned)
    if (hit) return this.opposite(hit)
  }

  opposite(hit: PickContact) {
    if (!hit.frame || !hit.rim) return
    return this.probe(hit.frame, holeX(hit.id) - hit.anchor.x, holeZ(hit.id) - hit.anchor.z)
  }

  private probe(f: GripFrame, x: number, z: number) {
    if (!this.lookup) return
    const length = Math.hypot(x, z) * f.scale
    // Probe progressively closer to the centre on a partially folded lip.
    for (const radius of [0.84, 0.68, 0.54]) {
      const other = this.lookup({ x: f.x + (x * radius) / length, z: f.z + (z * radius) / length })
      if (other.id === f.id && other.rim) return other
    }
  }

  private grasp(a?: PickContact, b?: PickContact): Grasp | undefined {
    if (!a || !b || opposition(a, b) < 0.35) return
    const x = a.anchor.x - b.anchor.x,
      z = a.anchor.z - b.anchor.z
    const length = Math.hypot(x, z) * (x < 0 ? -1 : 1)
    return { id: a.id, x: x / length, z: z / length }
  }

  // Aim between the picks to carry. Trace both sides against the visible
  // surface, including when one tip has been placed manually.
  center(pan: Pan, hit: PickContact) {
    if (!this.paired || !hit.frame || hit.rim || !canLift(pan.items[hit.id])) return
    const a = this.pinned ? this.partner() : this.probe(hit.frame, 1, 0)
    if (!a || a.id !== hit.id) return
    return this.grasp(a, this.opposite(a))
  }

  // A brief pause on the first rim is another way to lift. A sweep that
  // has already begun must never turn into a transfer between two balls.
  canHold(pan: Pan) {
    return this.waiting && this.grip?.id === pan.picked && !!pan.items[pan.picked].dough.support
  }

  hold(pan: Pan, ms: number, secondFinger = false) {
    if (!this.canHold(pan) || (!secondFinger && ms < gripDelay)) return false
    const grasp = this.grasp(this.grip, this.support)
    return !!grasp && this.lift(pan, grasp)
  }

  private lift(pan: Pan, grasp: Grasp) {
    if (!pan.lift(grasp.id)) return false
    this.reset()
    this.carrying = grasp
    this.pinned = undefined
    return true
  }

  brace(pan: Pan) {
    if (!this.grip || pan.picked !== this.grip.id) return
    const d = pan.items[pan.picked].dough
    this.support = this.partner(this.grip)
    d.support = d.torn ? 0 : opposition(this.grip, this.support)
    if (this.support && d.support) {
      d.supportX = this.support.anchor.x - holeX(pan.picked)
      d.supportZ = this.support.anchor.z - holeZ(pan.picked)
    }
  }

  private entry = 0
  private seekRound = false
  private visited = new Set<number>()
  get sweeping() {
    return this.visited.size > 0
  }
  reset() {
    this.preview = this.carrying = undefined
    this.waiting = false
    this.grip = this.support = undefined
    this.entry = 0
    this.seekRound = false
    this.visited.clear()
  }
  start(pan: Pan, hit: PickContact) {
    this.reset()
    const grasp = this.center(pan, hit)
    if (grasp) return this.lift(pan, grasp)
    // Allow a short insertion from the iron for a peel. Only a formed ball
    // can start a sweep from farther away or follow a previous contact.
    this.entry = hit.id < 0 ? 0.53 : 0
    this.seekRound = hit.id < 0 ? pan.items.some(canLift) : canLift(pan.items[hit.id])
    if (!this.catch(pan, hit)) {
      pan.flow.beginPick(hit.point.x, hit.point.z)
      return false
    }
    this.waiting = this.paired && this.sweeping
    return true
  }
  private catch(pan: Pan, hit: PickContact) {
    const { id, anchor, rim } = hit
    if (!rim || !pan.hook(id, anchor.x, anchor.z)) return false
    this.grip = hit
    this.brace(pan)
    this.seekRound = pan.items[id].dough.rolling
    if (this.seekRound) this.visited.add(id)
    this.entry = 0
    return true
  }
  move(pan: Pan, plane: Flat, dx: number, dz: number, dt: number, contact: () => PickContact) {
    if (pan.carried >= 0) return ''
    let hit: PickContact | undefined
    if (this.grip?.frame && pan.picked === this.grip.id) {
      const f = this.grip.frame
      if (this.sweeping) hit = contact()
      if (!hit || hit.id === f.id) {
        const outside = Math.hypot(plane.x - f.x, plane.z - f.z) * f.scale > 1
        const current = leverAt(f, plane, outside && (hit ?? contact()).id === f.id)
        const event = pan.movePick(current.x, current.z, dx, dz, dt)
        const d = pan.items[f.id].dough
        if (!d.held || d.engaged || d.travel > 0.085) this.waiting = false
        return event
      }
      // The visible surface ended before the pin slid off the shoulder.
      this.waiting = false
      pan.release()
    }
    if (this.entry > 0 || this.seekRound) {
      const ds = Math.hypot(dx, dz)
      const short = this.entry > 0
      this.entry = Math.max(0, this.entry - ds)
      hit ??= contact()
      if (hit.id >= 0 && !this.visited.has(hit.id)) {
        const round = canLift(pan.items[hit.id])
        const vx = hit.anchor.x - holeX(hit.id),
          vz = hit.anchor.z - holeZ(hit.id)
        const inward = -(vx * dx + vz * dz)
        this.entry = 0
        if ((short || round) && inward > ds * (round ? 0.08 : 0.4) && this.catch(pan, hit)) return 'hook'
      }
    }
    // Skim between balls without cutting or picking up loose ingredients.
    if (this.sweeping) return ''
    return pan.movePick(plane.x, plane.z, dx, dz, dt)
  }
}
