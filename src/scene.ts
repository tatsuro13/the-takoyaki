import { SauceMap, BoatStains } from './finish'
import { SauceDrops } from './drops'
import { floorY, type Runoff } from './runoff'
import { aimHeight, slope, nozzleHeight } from './drizzle'
import * as T from 'three/webgpu'
import { SideBoat } from './side-boat'
import { griddle, tray } from './griddle'
import { crustMaterial, crossSection, Dumpling, Garnishes, simmerTime } from './food'
import { environment, holeX, holeZ, place, random, softShadow, surface, vec } from './geometry'
import { Utensils } from './utensils'
import { Streams } from './streams'
import { Film } from './film'
import { batterMaterial } from './shape'
import { pose, pinHeight } from './surface'
import { gripFrame, pickContact, type PickDrag, type PickContact } from './pick'
import { PickSurface } from './pick-surface'
import { beyond, wells, wellAt } from './iron'
import { nozzleSpacing, clamp, smooth, canLift, type Pan, type Tool } from './simulation'

export type Stage = 'title' | 'cook' | 'finish' | 'result'
export type Pointer = {
  x: number
  y: number
  show: boolean
  down: boolean
  liftTime: number
  dock: number
  dx: number
  dy: number
}
export type Frame = {
  picks: PickDrag
  pan: Pan
  stage: Stage
  tool: Tool
  pointer: Pointer
  slice: number
  reduce: boolean
}
const PI = Math.PI

// Wisps are translucent billboards in world space, anchored to individual wells.
function vapour() {
  const rnd = random(407)
  const map = surface(128, 256, (c) => {
    c.filter = 'blur(9px)'
    c.lineCap = 'round'
    for (let k = 0; k < 30; k++) {
      c.lineWidth = 9 + rnd() * 16
      c.strokeStyle = 'rgba(255,252,246,.043)'
      c.beginPath()
      c.moveTo(57 + rnd() * 20, 243)
      c.bezierCurveTo(101 + rnd() * 25, 147, 7 + rnd() * 31, 120, 23 + 92 * rnd(), 22 + rnd() * 88)
      c.stroke()
    }
    c.filter = 'none'
    c.globalCompositeOperation = 'destination-in'
    const fade = c.createRadialGradient(64, 123, 5, 64, 123, 126)
    fade.addColorStop(0, 'white')
    fade.addColorStop(1, 'transparent')
    c.fillStyle = fade
    c.fillRect(0, 0, 128, 256)
  })
  return Array.from(
    { length: 24 },
    () => new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthWrite: false }))
  )
}

export class KitchenView {
  renderer: T.WebGPURenderer
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(26, 1, 0.2, 60)
  raycaster = new T.Raycaster()
  stove = griddle()
  film = new Film()
  streams = new Streams()
  garnish = new Garnishes()
  private sauce = new SauceMap()
  private plating = false
  private stains = new BoatStains()
  private drops = new SauceDrops()
  private runoff: Runoff[] = []
  boat = tray(this.stains.texture)
  dish = new SideBoat()
  utensils = new Utensils()
  food: Dumpling[] = []
  shadows: T.Mesh[] = []
  steam = vapour()
  slice = new T.Group()
  map = new T.Texture()
  center = new T.Texture()
  lastSlice = -1
  time = 0
  backend = ''
  private cameraY = 0.82
  private width = 0
  private height = 0
  private plane = new T.Plane(vec(0, 1, 0), 0)
  private pickSurface = new PickSurface()

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGPURenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setClearColor(0x000000, 0)
  }
  async init() {
    const loader = new T.TextureLoader()
    const [map, center] = await Promise.all([
      loader.loadAsync('/crust.webp'),
      loader.loadAsync('/center.webp'),
      this.renderer.init(),
    ])
    this.map = map
    this.center = center
    center.wrapS = center.wrapT = T.MirroredRepeatWrapping
    center.colorSpace = T.SRGBColorSpace
    this.backend = this.renderer.backend instanceof T.WebGPUBackend ? 'WebGPU' : 'WebGL 2'
    this.scene.environment = environment()
    this.scene.environmentIntensity = 0.605
    this.scene.add(
      this.film.root,
      this.streams.root,
      this.garnish.root,
      this.stove.g,
      this.boat,
      this.dish.root,
      this.drops.root,
      this.utensils.group,
      this.utensils.second,
      ...this.steam
    )
    const sun = place(this.scene, new T.DirectionalLight(0xffebcf, 2.61), -5, 8, -3)
    sun.target.position.set(0, 0, 0)
    place(this.scene, new T.DirectionalLight(0xffe2b4, 1.72), 5, 3, -6)
    place(this.scene, new T.DirectionalLight(0xfff4e2, 0.37), -2, 6, 5)
    place(this.scene, new T.HemisphereLight(0xfff4ea, 0x664736, 0.62), 0, 1, 0)
    const material = crustMaterial(map, center)
    const plated = crustMaterial(map, center, this.sauce.texture)
    const batter = batterMaterial(center)
    for (let i = 0; i < wells; i++) {
      const d = new Dumpling(i, material, plated, batter)
      this.scene.add(d.root)
      this.food.push(d)
      if (i < 8) this.shadows.push(softShadow(this.scene, 2.32, 2.32, -0.479, true, 0.88))
    }
    this.resize()
  }
  resize(plate = this.plating) {
    this.plating = plate
    const w = (this.width = innerWidth),
      h = (this.height = innerHeight)
    this.renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio, Math.sqrt(3240000 / (w * h))))
    this.renderer.setSize(w, h, false)
    const D = plate ? 18.7 : 29.6
    this.cameraY = plate ? 0.82 : 0.704
    const span = plate
      ? Math.max(h < 600 ? 9.2 : 8.4, ((w <= 610 ? 11.64 : 13.55) * h) / w)
      : Math.max(h < 600 ? 14.94 : 13.52, ((w <= 610 ? 16.9 : 20.38) * h) / w)
    const cam = this.camera
    cam.fov = (2 * Math.atan(span / (2 * D)) * 180) / PI
    cam.aspect = w / h
    cam.position.set(0, D * this.cameraY, D * Math.sqrt(1 - this.cameraY ** 2))
    cam.lookAt(0, 0, 0)
    cam.setViewOffset(w, h, 0, (w <= 610 ? 0.067 : plate ? -0.024 : 0.014) * h, w, h)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
  }
  project(x: number, y: number, z: number) {
    const p = vec(x, y, z).project(this.camera)
    return { x: (0.5 + 0.5 * p.x) * this.width, y: (0.5 - 0.5 * p.y) * this.height }
  }
  onPlane(x: number, y: number, altitude = 0) {
    this.raycaster.setFromCamera(
      new T.Vector2((2 * x) / this.width - 1, 1 - (2 * y) / this.height),
      this.camera
    )
    this.plane.constant = -altitude
    return this.raycaster.ray.intersectPlane(this.plane, vec()) ?? vec()
  }
  cell(i: number, pan: Pan, trayMode: boolean) {
    if (!trayMode) return vec(holeX(i), 0, holeZ(i))
    const row = pan.served.length > 4
    const count = row ? Math.ceil(pan.served.length / 2) : pan.served.length
    const end = i >= count
    const n = end ? pan.served.length - count : count
    return vec(((i % count) - (n - 1) * 0.5) * 2.02, 0.43, row ? (end ? 1.003 : -1.003) : 0)
  }
  hit(x: number, y: number, pan: Pan, plated = false) {
    const p = this.onPlane(x, y, plated ? 0.96 : 0)
    if (!plated) {
      if (beyond(p.x, p.z) > 0.31) {
        const lower = this.onPlane(x, y, -0.9)
        if (beyond(lower.x, lower.z) > 0.31) p.copy(lower)
      }
      const id = wellAt(p.x, p.z, 1.065)
      return { p, id, dist: id < 0 ? Infinity : Math.hypot(p.x - holeX(id), p.z - holeZ(id)) }
    }
    const n = pan.served.length
    let id = -1,
      dist = 1e6
    for (let i = 0; i < n; i++) {
      const c = this.cell(i, pan, plated)
      const r = Math.hypot(p.x - c.x, p.z - c.z)
      if (r < dist) {
        dist = r
        id = i
      }
    }
    return { p, dist, id: dist < 1.07 ? id : -1 }
  }
  // Use the first visible triangle, including the exposed underside and the
  // pool during a turn. Reject submerged triangles hidden by the iron lip.
  pickAt(x: number, y: number, pan: Pan, reduce = false) {
    const plane = this.onPlane(x, y)
    const opening = wellAt(plane.x, plane.z, 1)
    let nearest: T.Vector3 | undefined,
      id = -1
    for (const [i, food] of this.food.entries()) {
      if (!food.root.visible || !pan.items[i].amount || pan.items[i].plated) continue
      for (const surface of food.pickSurfaces) {
        if (!surface.visible) continue
        const hit = this.pickSurface.intersect(this.raycaster.ray, surface, surface === food.ball)
        if (!hit || (hit.y < 0 && i !== opening) || (nearest && hit.y <= nearest.y)) continue
        nearest = hit
        id = i
      }
    }
    if (nearest) return pickContact(plane, nearest, gripFrame(pan.items[id], this.camera.position, reduce))
    const floor = beyond(plane.x, plane.z) > 0.31 ? this.onPlane(x, y, -0.9) : plane
    return pickContact(plane, floor)
  }
  // Align the physical boat with its drop area even when the controls
  // move above the griddle on a narrow display.
  positionDish(rect: DOMRect) {
    if (this.plating) this.resize(false)
    const root = this.dish.root
    const w = rect.width - 6,
      h = rect.height - 23
    const tall = w < h
    const c = this.onPlane(rect.left + rect.width / 2, rect.top + h / 2 + 1, 0.15)
    const pixels = this.project(c.x + 1, c.y, c.z).x - this.project(c.x, c.y, c.z).x
    root.position.copy(c)
    root.rotation.set(0.54, tall ? -PI / 2 : 0, 0)
    root.scale.setScalar(Math.min(Math.max(w, h) / 10, Math.min(w, h) / 5) / pixels)
  }

  private handSide = 1
  private showPair(frame: Frame, hit: PickContact) {
    const { pan, pointer, picks } = frame
    const { group, hand, tools, second } = this.utensils
    tools.pick.visible = false
    hand.visible = second.visible = true
    const grasp = picks.carrying ?? picks.preview
    if (grasp) {
      const food = this.food[grasp.id]
      const r = food.radius * food.root.scale.x
      const pinch = picks.carrying ? (frame.reduce ? 1 : smooth(0, 0.115, pointer.liftTime)) : 0
      const radius = r * (1.055 - 0.22 * pinch)
      const squeeze = 0.035 * pinch
      for (const [tool, side] of [
        [group, 1],
        [second, -1],
      ] as const) {
        tool.scale.x = side
        tool.position.copy(food.root.position)
        tool.position.x += side * grasp.x * radius
        tool.position.z += side * grasp.z * radius + 0.095 * r
        tool.position.y += r * (0.19 - 0.43 * pinch)
        tool.rotation.set(-0.06 + 0.26 * pinch, -side * (0.04 + squeeze), side * (0.065 - 0.142 * pinch))
      }
      return
    }
    const dough = pan.items[pan.picked]?.dough
    const other = picks.otherTip(pan, pointer.down ? undefined : hit)
    // Choose the hand nearest the entry point and keep that grip even
    // when a curved stroke crosses the middle of the well.
    if (dough) this.handSide = dough.startX < (dough.support ? dough.supportX : 0) ? -1 : 1
    else if (other && Math.abs(hit.point.x - other.point.x) > 0.04)
      this.handSide = hit.point.x < other.point.x ? -1 : 1
    const side = this.handSide
    // Mirror the entire handle, not the tip's position or the input ray.
    group.scale.x = side
    second.scale.x = -side
    group.rotation.y = dough ? -side * 0.06 + clamp(dough.x - dough.startX, -1, 1) * 0.14 : 0
    group.rotation.z *= side
    group.rotation.x *= 0.55
    const load = dough ? dough.support * clamp(dough.stretch + 1.5 * dough.lift) : 0
    second.rotation.set(-0.04 - 0.1 * load, -side * (0.045 - 0.09 * load), -side * 0.06 * load)
    if (other) {
      const { x, y, z } = other.point
      const q = this.project(x, y, z)
      const contact = dough ? this.pickAt(q.x, q.y, pan, frame.reduce) : other
      const height = contact.id === other.id ? contact.point.y : y
      second.position.copy(this.onPlane(q.x, q.y, height + (pointer.down || picks.pinned ? 0.006 : 0.048)))
    } else {
      second.position.set(
        group.position.x - side * 1.46,
        Math.max(1.04, group.position.y + 0.36),
        group.position.z + 0.54
      )
    }
  }
  private carry(food: Dumpling, frame: Frame) {
    const { pointer, pan, reduce } = frame
    const t = pointer.liftTime
    const lift = reduce ? 1 : smooth(0.035, 0.245, t)
    const dock = pointer.dock
    const c = food.root.position
    const offset = reduce ? 1 : smooth(0, 0.3, t)
    const x = pointer.x + pointer.dx * (1 - offset)
    const y = pointer.y + pointer.dy * (1 - offset)
    const height = 2.03 * lift
    // The initial offset keeps the ball in its own well during the pinch.
    // Once airborne it rides just above the finger, leaving the rim clear.
    c.copy(this.onPlane(x, y, height))
    c.y += (0.78 + (reduce ? 0 : 0.08 * Math.sin(t * 6))) * lift
    if (dock > 0) {
      const seat = this.dish.next(pan)
      const scale = this.dish.root.scale.x
      const above = this.project(seat.x, seat.y, seat.z)
      c.lerp(this.onPlane(above.x, above.y, seat.y + 1.43), dock)
      food.root.scale.setScalar(1 + (Math.min(0.84, scale * 1.74) - 1) * dock)
    }
  }
  liftAt(x: number, y: number, pan: Pan) {
    this.onPlane(x, y)
    const balls = this.food.filter((_, i) => canLift(pan.items[i])).map((d) => d.ball)
    const first = this.raycaster.intersectObjects(balls, false)[0]
    return first ? this.food.findIndex((d) => d.ball === first.object) : -1
  }
  // Centre of the bottle stream on the actual deformed crust, or on
  // the wooden bottom when the player squeezes between the balls.
  trayPoint(x: number, y: number, pan: Pan) {
    const floor = this.onPlane(x, y, floorY)
    const balls = this.food.slice(0, pan.served.length).map((f) => f.ball)
    const first = this.raycaster.intersectObjects(balls, false)[0]
    if (first) {
      const id = balls.findIndex((b) => b === first.object)
      const normal = first.point.clone().sub(this.food[id].root.position).normalize()
      return { id, p: first.point, normal }
    }
    if (Math.abs(floor.x) < 4.18 && Math.abs(floor.z) < 2.07)
      return { id: -1, p: floor, normal: vec(0, 1, 0) }
  }
  pourPoint(x: number, z: number, pan: Pan) {
    let y = floorY,
      id = -1
    for (let i = 0; i < pan.served.length; i++) {
      const h = this.food[i].tray.height(x, z)
      if (h > y) {
        y = h
        id = i
      }
    }
    const p = vec(x, y, z + (y - aimHeight) * slope)
    if (id >= 0) return { p, id, normal: this.food[id].tray.normal(p) }
    if (Math.abs(x) < 4.17 && Math.abs(p.z) < 2.065) {
      const lift = this.stains.lift(x, p.z)
      p.y += lift
      p.z += lift * slope
      return { p, id, normal: vec(0, 1, 0) }
    }
  }
  private updateCut(frame: Frame) {
    if (frame.slice === this.lastSlice) return
    this.lastSlice = frame.slice
    this.scene.remove(this.slice)
    // Only the section geometry and copied interior materials are short-lived.
    this.slice.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.geometry.dispose()
        if (o.material.userData.section) o.material.dispose()
        if (o instanceof T.InstancedMesh) o.dispose()
      }
    })
    this.slice = new T.Group()
    if (frame.slice !== -1) {
      this.slice = crossSection(frame.pan.served[frame.slice], this.map, this.center)
      this.slice.scale.setScalar(1.84)
      this.slice.position.set(0, 1.24, 0.66)
      this.scene.add(this.slice)
    }
  }
  draw(frame: Frame, dt: number) {
    this.time += dt
    const { stage, pan, pointer, tool, reduce } = frame
    const t = reduce ? 1 : this.time
    simmerTime.value = t
    const preview = stage === 'title',
      plate = stage === 'finish' || stage === 'result'
    if (plate !== this.plating) this.resize(plate)
    this.streams.root.visible = stage === 'cook'
    if (this.streams.root.visible) this.streams.update(pan.flow, reduce)
    this.film.root.visible = !plate
    if (!plate) this.film.update(pan.iron)
    this.garnish.root.visible = frame.slice < 0 && !preview
    if (this.garnish.root.visible) this.garnish.update(pan, plate, t, reduce)
    this.stove.g.visible = !plate
    this.stove.rotator.rotation.z = (1 - pan.power) * 1.015
    this.boat.visible = plate
    if (this.dish.root.visible) this.dish.update(pan, dt)
    if (pan.carried >= 0) pointer.liftTime += dt
    this.drops.root.visible = plate && frame.slice < 0
    this.runoff.length = 0
    this.updateCut(frame)
    for (const [i, entry] of this.food.entries()) {
      const p = plate ? pan.served[i] : pan.items[i]
      if (!plate) this.stove.wells[i](pan.iron, p)
      if (plate && i >= this.shadows.length) {
        entry.root.visible = false
        continue
      }
      const c = this.cell(i, pan, plate)
      const shadow = this.shadows[i]
      if (shadow) {
        shadow.visible = plate && (frame.slice === -1 ? !!p : i < 2)
        if (frame.slice !== -1) {
          shadow.position.set(i === 0 ? -2.08 : 2.08, -0.482, 0.17)
          shadow.scale.setScalar(1.62)
        } else {
          shadow.scale.setScalar(1)
          shadow.position.set(c.x, -0.487, c.z)
        }
      }
      if (!p || frame.slice >= 0) {
        entry.root.visible = false
        continue
      }
      entry.root.position.copy(c)
      const carried = stage === 'cook' && pan.carried === i
      entry.root.rotation.y = plate ? 0.21 * Math.sin(i * 315) : 0
      entry.root.scale.setScalar(plate ? 1.008 : 1)
      if (carried) this.carry(entry, frame)
      entry.update(p, t, plate, reduce, preview, carried)
      if (plate) this.runoff.push(entry.tray.glazeBall(pan, i, this.sauce, entry.ball, entry.radius))
    }
    if (this.drops.root.visible) {
      this.stains.update(pan.paint, this.runoff, pan.finishTime, reduce)
      this.drops.update(this.runoff, pan.finishTime, reduce)
    }
    this.steam.forEach((s, i) => {
      const idx = i % (plate ? pan.served.length : wells),
        p = plate ? pan.served[idx] : pan.items[idx]
      const progress = (t * (0.37 + 0.05 * (i % 3)) + i * 0.469) % 1
      s.visible = !reduce && p && p.heat > 12 && (plate || !p.plated) && frame.slice < 0
      if (!s.visible) return
      const c = this.food[idx].root.position
      s.material.opacity =
        (0.09 + 0.073 * Math.sin(i * 7) ** 2) *
        Math.sin(progress * PI) *
        smooth(10, 48, p.heat) *
        (plate ? 0.55 : 1)
      s.position.set(
        c.x + 0.41 * Math.sin(i * 31) + 0.27 * Math.sin(progress * 6 + i),
        c.y + (p.turns ? 0.78 : 0) + progress * 1.61,
        c.z - 0.29 - progress * 0.45
      )
      s.scale.set(0.37 + progress * 0.97, 0.24 + progress * 2.61, 1)
      s.material.rotation = 0.29 * Math.sin(i + progress * 6)
    })
    const u = this.utensils
    u.second.visible = false
    u.group.scale.x = 1
    u.group.visible = stage !== 'result' && (preview || pointer.show)
    if (u.group.visible) {
      const pos = this.onPlane(pointer.x, pointer.y, plate ? 1.45 : 0)
      u.group.position.copy(pos)
      u.group.rotation.z = 0
      if (preview) {
        u.group.position.set(1.5, 0.895 + 0.036 * Math.cos(t * 1.67), 3.62)
        u.group.rotation.y = 0.18
        u.update('pick', false, t)
      } else if (tool === 'pick') {
        u.update(tool, pointer.down, t)
        u.group.visible = pointer.down || beyond(pos.x, pos.z) < 2.98
        const hit = this.pickAt(pointer.x, pointer.y, pan, reduce)
        const raised = pan.flow.pin
        if (raised && !pointer.down) {
          const tip = raised.top
          u.group.position.set(tip.x, tip.y, tip.z)
          u.group.rotation.x = 0.08
          u.group.rotation.z = reduce ? 0 : 0.055 * Math.sin(Math.min(Math.PI, raised.age * 8))
        } else {
          let contactY = hit.point.y
          if (pointer.down && pan.picked >= 0) {
            const f = pose(pan.items[pan.picked], false, reduce),
              d = f.d
            if (hit.id < 0) contactY = Math.max(contactY, pinHeight(f))
            const lever = clamp(f.stretch + 0.88 * f.lift)
            u.group.rotation.x = 0.022 + 0.115 * lever
            u.group.rotation.y = -0.09 + 0.26 * clamp(d.x - d.startX, -1, 1)
            u.group.rotation.z = 0.11 * lever + 0.13 * d.recoil
          }
          // Approach along the viewing ray so the tip stays under the pointer
          // while the rotating skin changes height.
          u.group.position.copy(this.onPlane(pointer.x, pointer.y, contactY + (pointer.down ? 0.008 : 0.045)))
        }
        if (frame.picks.paired && u.group.visible) this.showPair(frame, hit)
      } else {
        const { id, dist } = this.hit(pointer.x, pointer.y, pan, plate)
        const aim = pointer.down ? pan.aim : this.onPlane(pointer.x, pointer.y, aimHeight)
        const point = plate ? this.pourPoint(aim.x, aim.z, pan)?.p : this.hit(pointer.x, pointer.y, pan).p
        const p = pan.items[id]
        u.group.visible = pointer.down || (plate ? !!point : beyond(pos.x, pos.z) < 2.98)
        let height = plate
          ? (point?.y ?? 1.44)
          : p?.turns
            ? 0.14 + 0.85 * Math.sqrt(clamp(1 - dist * dist))
            : 0
        if (!plate && point && beyond(point.x, point.z) > 0.31) height = -0.9
        if (!plate && !p?.amount && tool === 'oil' && id >= 0)
          height = -0.9 * Math.sqrt(clamp(1 - dist * dist))
        const alt = height + (pointer.down ? 0.012 : 0.18)
        if (!plate && point && tool === 'batter') {
          const spout = pan.flow.threads.find((b) => b.kind === 'spout')
          if (spout) u.group.position.set(spout.top.x, spout.top.y - 1.53, spout.top.z)
          else
            u.group.position.set(
              point.x,
              (beyond(point.x, point.z) > 0.31 ? -0.9 : 0) + (pointer.down ? 0.012 : 0.18),
              point.z
            )
        } else if (tool === 'oil' && point) u.group.position.set(point.x, alt, point.z)
        else u.group.position.copy(this.onPlane(pointer.x, pointer.y, alt))
        if (tool === 'serve' && pan.carried >= 0) {
          u.group.position.copy(this.food[pan.carried].root.position)
          u.group.position.y += 0.64 * this.food[pan.carried].root.scale.x
        }
        u.update(tool, pointer.down, t, pan.pressure, pan.padMl)
        if (plate) {
          u.group.rotation.set(0, 0, 0)
          const bottle = tool === 'sauce' || tool === 'mayo'
          const top = (bottle ? 2.13 : nozzleHeight) + (pointer.down ? 0 : 0.18)
          u.group.position.set(aim.x, top, aim.z + (top - aimHeight) * slope)
          if (tool === 'bonito' || tool === 'aonori') {
            u.group.rotation.z = pointer.down ? 0.78 + 0.14 * Math.sin(t * 18) : 0.06
          }
          if (bottle) {
            const a = pan.nozzleAngle
            const heights = [-1, 0, 1].map((k) => {
              const tip = this.pourPoint(
                aim.x - k * nozzleSpacing * Math.sin(a),
                aim.z + k * nozzleSpacing * Math.cos(a),
                pan
              )
              return tip ? top - tip.p.y : 0
            })
            u.bottles[tool].squeeze(pan, pointer.down, heights)
          }
        }
      }
    }
    this.renderer.render(this.scene, this.camera)
  }
}
