import { boil, boilState } from './boil.ts'
import { BatterFlow } from './flow.ts'
import {
  makeDough,
  rollFrame,
  rollTravel,
  hook,
  pull,
  unhook,
  integrate,
  disturb,
  type PickFeedback,
} from './dough.ts'
import { Iron, capacity, wellAt, holeX, holeZ, wells, beyond, cellAt } from './iron.ts'
// Seconds below are equivalent seconds at the centre of the plate on medium heat.
export const ingredients = ['tako', 'tenkasu', 'negi', 'beni'] as const
export const cookingTools = ['oil', 'batter', ...ingredients, 'pick', 'serve', 'wipe'] as const
export const toppings = ['sauce', 'mayo', 'aonori', 'bonito'] as const
export type Ingredient = (typeof ingredients)[number]
export type Topping = (typeof toppings)[number]
export type Tool = (typeof cookingTools)[number] | Topping
export const names: Record<Tool, string> = {
  oil: '油引き',
  batter: '生地',
  tako: 'たこ',
  tenkasu: '天かす',
  negi: '青ねぎ',
  beni: '紅しょうが',
  pick: 'ピック',
  serve: '舟皿',
  wipe: '掃除',
  sauce: 'ソース',
  mayo: 'マヨネーズ',
  aonori: '青のり',
  bonito: 'かつお節',
}
export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
export function smooth(a: number, b: number, x: number) {
  const u = clamp((x - a) / (b - a))
  return u * u * (3 - 2 * u)
}
export const heatNames = ['弱火', '中火', '強火']
export const rate = [0.59, 1, 1.52]
export const step = 1 / 30
export type Piece = { kind: Ingredient; x: number; z: number; angle: number; when: number; heat: number }
export type Paint = {
  stroke: number
  line: number
  id: number
  when: number
  kind: Topping
  release?: { x: number; z: number; bed: number; duration: number }
  x: number
  y: number
  z: number
  nx: number
  ny: number
  nz: number
  size: number
  angle: number
}
export const paintLimit = 18000
export const nozzleSpacing = 0.148
export const boatSize = 8
export const canHook = (i: number, x: number, z: number) => {
  const reach = Math.hypot(x - holeX(i), z - holeZ(i))
  return i >= 0 && reach >= 0.48 && reach <= 1.08
}
export const canLift = (p: Portion) => p.turns >= 1.6 && p.amount > 0
export const level = (p: Portion) =>
  0.047 - 0.965 * Math.pow(1 - Math.sqrt(clamp(p.amount + p.filling.tako * 0.105)), 1.08)
export function makePortion(index: number) {
  return {
    index,
    oil: 0,
    oilMl: 0,
    pool: 0,
    coverage: 0,
    amount: 0,
    age: 0,
    heat: 0,
    firstTurn: 0,
    pickAngle: 0,
    pickDirection: 1,
    turns: 0,
    orientation: 0,
    tears: 0,
    bits: [] as Piece[],
    dough: makeDough(),
    boil: boilState(),
    contact: [0, 0, 0, 0, 0, 0],
    plated: false,
    takoAt: -1,
    dropTime: -1,
    filling: { tako: 0, tenkasu: 0, negi: 0, beni: 0 },
    topping: { sauce: 0, mayo: 0, aonori: 0, bonito: 0 },
  }
}
export type Portion = ReturnType<typeof makePortion>
export const wet = (p: Portion) => p.amount > 0 && !p.plated
export const skin = (p: Portion) => smooth(74, 155, p.heat)
export const depth = (p: Portion) =>
  p.takoAt < 0 ? 0 : clamp(0.1 + 0.49 * smooth(0, 38, p.takoAt) + 0.37 * smooth(69, 159, p.takoAt))
export const tan = (p: Portion, i: number) =>
  Math.max(0, (p.contact[i] + Math.max(0, p.heat - 140) * 0.23 - 22) / 152)
// Material faces are -Y, -Z, +Y, +Z, +X, -X. Browning and sticking
// depend on the same face pointing down at the hot iron.
function downward(p: Portion, i: number) {
  const m = p.dough.basis
  return i === 0 ? m[4] : i === 1 ? m[5] : i === 2 ? -m[4] : i === 3 ? -m[5] : i === 4 ? -m[3] : m[3]
}
function stuckFace(p: Portion) {
  let stuck = 0
  for (let i = 0; i < 6; i++)
    stuck = Math.max(stuck, smooth(0.26, 0.94, downward(p, i)) * smooth(1.17, 1.62, tan(p, i)))
  return stuck
}
export const colors = (p: Portion) => p.contact.map((_, i) => tan(p, i))
export const roundness = (p: Portion) =>
  clamp(1 - p.tears - 0.38 * clamp((1.13 - p.amount) / 0.6) - 0.43 * smooth(210, 320, p.firstTurn))
export const average = (a: number[]) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length)
export function readiness(p: Portion) {
  if (p.plated) return '舟皿に盛りました'
  if (!p.amount)
    return p.oilMl > 0.93
      ? '底に油がたまっています'
      : p.coverage > 0.6
        ? '油がなじんでいます'
        : p.oil
          ? '縁にも油を広げましょう'
          : '油を引けます'
  if (p.amount < 0.19 && !p.turns) return '少量の生地が残っています'
  if (Math.max(...colors(p)) > 1.53) return '焦げ始めています'
  if (!p.turns) {
    if (p.heat < 30) return p.filling.tako ? 'たこが底に沈んでいます' : 'まだ生地がゆるいです'
    if (p.heat <= 68) return p.filling.tako ? '薬味を散らせます' : 'たこの入れどきです'
    if (p.heat < 133) return 'ふちが固まり始めました'
    if (p.heat < 215) return '切り分けて、最初の返しを'
    return '生地が固まっています'
  }
  if (p.turns < 1.6) return '同じ縁からもう一度起こしましょう'
  if (p.heat < 260 || Math.min(...colors(p)) < 0.42) return '白いところを下にして焼きます'
  if (p.heat < 300) return 'もう少しで焼き上がります'
  return 'そろそろ舟皿へ'
}
export class Pan {
  iron = new Iron()
  flow = new BatterFlow()
  loose: Piece[] = []
  paint: Paint[] = []
  finishTime = 0
  triple = true
  straight = false
  nozzleAngle = 0
  aim = { x: 0, z: 0 }
  amounts = { sauce: 0.62, mayo: 0.44, aonori: 0.56, bonito: 0.55 }
  undo() {
    const stroke = this.paint.at(-1)?.stroke
    if (stroke === undefined) return
    while (this.paint.at(-1)?.stroke === stroke) {
      const dot = this.paint.pop()!
      if (dot.id >= 0) this.served[dot.id].topping[dot.kind]--
    }
  }
  finished = 0
  waiting: Portion[] = []
  items = Array.from({ length: wells }, (_, i) => makePortion(i))
  served: Portion[] = []
  power = 1
  temperature = 1
  time = 0
  elapsed = 0
  readonly padCapacity = 12
  padMl = this.padCapacity
  pressure = 0.55
  private carry = 0
  private ticks = 0
  picked = -1
  // Keep the well reserved for a cancelled drag. Only the release over
  // the boat consumes the portion and frees its well.
  carried = -1

  lift(i: number) {
    if (this.carried >= 0 || !this.items[i] || !canLift(this.items[i])) return false
    this.release(true)
    this.flow.dropTool('pick')
    this.carried = i
    return true
  }

  putDown(inBoat: boolean) {
    const i = this.carried
    this.carried = -1
    return i >= 0 && inBoat && !this.plate(i)
  }

  advance(seconds: number) {
    this.carry += seconds
    // Resolve pinch-off and flight up to 120 Hz. Heating and bulk
    // flow remain on the slower 30 Hz clock, independent of rendering.
    while (this.carry >= step / 4 - 1e-9) {
      this.carry -= step / 4
      this.flow.tick(this)
      if (++this.ticks % 4) continue
      this.elapsed += step
      this.temperature += ((rate[this.power] - this.temperature) * step) / 6
      this.iron.advance(this.items, step * this.temperature, this.carried)
      if (this.ticks % 12 === 0)
        this.iron.settleOil(step * 3 * (0.73 + 0.27 * this.temperature), (i) => this.oilState(i))
      if (this.iron.soiled && this.ticks % 12 === 0) this.flow.runoff(this.iron)
      if (this.items.some(wet) || this.iron.soiled || this.loose.length) this.time += step
      for (const bit of this.loose) if (beyond(bit.x, bit.z) < 0.26) bit.heat += step * this.temperature
      for (const p of this.items) {
        if (p.index === this.carried || !wet(p)) continue
        p.age += step
        const zone =
          1.058 - 0.0025 * holeX(p.index) ** 2 - 0.003 * holeZ(p.index) ** 2 + 0.012 * Math.sin(p.index * 23)
        const dh = step * zone * this.temperature * clamp(1.08 - 0.06 * p.amount, 0.95, 1.08)
        p.heat += dh
        boil(p, dh, step)
        const d = p.dough
        if (d.active) {
          const delta = integrate(p, step)
          if (Math.abs(delta) > 1e-9) this.turn(p.index, delta, d.axis)
        }
        const dose =
          dh *
          (0.18 + 0.82 * smooth(76, 130, p.heat)) *
          (1 + 0.06 * p.oil + 0.065 * smooth(0.8, 1.7, p.oilMl)) *
          (1 - 0.9 * smooth(0.025, 0.35, d.lift))
        for (let i = 0; i < 6; i++) p.contact[i] += dose * clamp(0.42 + downward(p, i) * 0.58)
      }
    }
  }
  private oilState(i: number) {
    const { ml, coverage, pool } = this.iron.measure(i)
    const p = this.items[i]
    p.oilMl = ml
    p.pool = pool
    p.coverage = coverage
    p.oil = clamp(0.55 * (1 - Math.exp(-ml * 4.7)) + 0.83 * coverage)
  }
  private oilNear(x: number, z: number) {
    for (let i = 0; i < wells; i++) if ((holeX(i) - x) ** 2 + (holeZ(i) - z) ** 2 < 3.25) this.oilState(i)
  }
  refill() {
    this.padMl = this.padCapacity
  }
  coat(x: number, z: number, dt: number, distance: number) {
    if (this.padMl <= 0 || cellAt(x, z) < 0) return
    const push = clamp(this.pressure)
    const rate = (0.14 + 1.56 * push) * Math.min(1, Math.sqrt(this.padMl / 2))
    const ml = Math.min(this.padMl, rate * (0.47 * dt + 0.174 * distance))
    if (ml <= 0) return
    this.padMl -= ml
    this.iron.grease(x, z, ml, 0.32 + 0.34 * push)
    this.oilNear(x, z)
  }
  grease(x: number, z: number, strength: number) {
    this.iron.grease(x, z, strength * 0.14, 0.62)
    this.oilNear(x, z)
  }
  pour(x: number, z: number, volume: number) {
    if (volume <= 0 || cellAt(x, z) < 0) return
    const i = wellAt(x, z)
    if (i >= 0) {
      const p = this.items[i]
      const add = Math.max(0, Math.min(volume, capacity(p) - p.amount))
      if (add) {
        if (p.amount) p.heat *= 1 - ((p.turns ? 0.18 : 0.42) * add) / (p.amount + add)
        disturb(p, x - holeX(i), z - holeZ(i), add)
        p.amount += add
        volume -= add
        if (p.turns) p.tears = Math.max(0, p.tears - add * 0.58)
      }
    }
    if (volume > 0) this.iron.deposit(x, z, volume)
  }
  add(x: number, z: number, kind: Ingredient, angle = Math.random() * 6.283) {
    if (cellAt(x, z) < 0) return
    const i = wellAt(x, z, kind === 'tako' ? 0.9 : 0.99)
    const p = this.items[i]
    const bit: Piece = { x, z, kind, angle, when: this.elapsed, heat: 0 }
    if (!p || p.turns >= 0.65 || p.bits.length >= 180 || (kind === 'tako' && p.filling.tako >= 3)) {
      if (this.loose.length >= 1600) this.loose.shift()
      this.loose.push(bit)
      return
    }
    bit.x -= holeX(i)
    bit.z -= holeZ(i)
    p.bits.push(bit)
    if (kind === 'tako') {
      if (!p.filling.tako) {
        p.takoAt = p.heat
        p.dropTime = p.age
      }
      p.filling.tako++
      if (p.amount) disturb(p, bit.x, bit.z, 0.105)
      const pushed = Math.max(0, p.amount - capacity(p))
      if (pushed) {
        p.amount -= pushed
        this.iron.deposit(x, z, pushed)
      }
    } else p.filling[kind] += 1 / (kind === 'beni' ? 9 : kind === 'negi' ? 14 : 18)
    return p
  }
  wipe(x: number, z: number, force: number) {
    this.iron.wipe(x, z, force)
    const i = wellAt(x, z),
      p = this.items[i]
    if (p) {
      // Sweep out only splashes and small scraps, never a whole batch.
      if (p.amount < 0.24 && !p.turns && force > 0.12) this.items[i] = makePortion(i)
    }
    this.oilNear(x, z)
    for (let j = this.loose.length - 1; j >= 0; j--) {
      const b = this.loose[j]
      if ((x - b.x) ** 2 + (z - b.z) ** 2 < 0.32) this.loose.splice(j, 1)
    }
  }
  scrape(x: number, z: number, dx: number, dz: number) {
    const distance = Math.hypot(dx, dz)
    if (distance < 0.00001) return
    for (let j = this.loose.length - 1; j >= 0; j--) {
      const b = this.loose[j]
      if ((x - b.x) ** 2 + (z - b.z) ** 2 > (b.kind === 'tako' ? 0.124 : 0.041)) continue
      b.x += dx
      b.z += dz
      const cup = this.items[wellAt(b.x, b.z, b.kind === 'tako' ? 0.9 : 0.98)]
      if (cup && cup.turns < 0.65 && cup.bits.length < 180 && (b.kind !== 'tako' || cup.filling.tako < 3)) {
        this.loose.splice(j, 1)
        this.add(b.x, b.z, b.kind, b.angle)
      }
    }
    const { liquid, crust } = this.iron.scoop(x, z, 0.148)
    const mass = liquid + crust
    if (!mass) return
    const toX = x + (dx * 0.255) / distance,
      toZ = z + (dz * 0.255) / distance
    const i = wellAt(toX, toZ)
    const p = this.items[i]
    if (p && wet(p)) {
      disturb(p, toX - holeX(i), toZ - holeZ(i), liquid)
      p.amount += mass
      p.tears = Math.max(0, p.tears - mass * 0.4)
    } else {
      // Keep the cut open. Push cooked crumbs ahead of the point.
      const k = cellAt(toX, toZ)
      if (k < 0) return
      if (liquid) this.iron.deposit(toX, toZ, liquid)
      this.iron.crust[k] += crust
      if (crust) this.iron.heat[k] = Math.max(45, this.iron.heat[k])
    }
  }
  hook(i: number, x: number, z: number) {
    if (this.carried >= 0) return false
    this.release(true)
    this.flow.beginPick(x, z)
    const p = this.items[i]
    if (!p || !wet(p) || !canHook(i, x, z)) return false
    x -= holeX(i)
    z -= holeZ(i)
    const reach = Math.hypot(x, z)
    this.picked = i
    const k = cellAt(holeX(i) + (x * 0.84) / reach, holeZ(i) + (z * 0.84) / reach)
    const release = p.oilMl > 0 ? 0.68 * p.oil + 0.32 * clamp(this.iron.oil[k]) : p.oil
    hook(p, x, z, this.iron.anchored(i, Math.atan2(z, x)), release, canLift(p) ? stuckFace(p) : undefined)
    return true
  }
  movePick(x: number, z: number, dx: number, dz: number, dt: number): PickFeedback {
    const i = this.picked
    if (i < 0) {
      this.scrape(x, z, dx, dz)
      return ''
    }
    const p = this.items[i]
    const u = x - holeX(i),
      v = z - holeZ(i),
      dist = Math.hypot(u, v)
    if (dist > 1.22 || dist < 0.14) {
      this.release()
      return ''
    }
    const event = pull(p, u, v, dt)
    // Past the shoulder the pin slips off and can reach another ball.
    if (p.dough.rolling && (p.dough.draw >= rollTravel || dist < 0.27)) this.release()
    if (event === 'wet' || event === 'rip') {
      const d = p.dough
      this.rupture(
        p,
        d.angle,
        (0.018 + (0.035 * d.fast) / 27 + 0.044 * d.adhesion) * (event === 'wet' ? 1.25 : 1)
      )
    }
    return event
  }
  release(cancel = false, tip?: { x: number; y: number; z: number }) {
    if (this.picked < 0) return
    const p = this.items[this.picked]
    if (!cancel)
      this.flow.lift(
        this,
        p.index,
        tip?.x ?? holeX(p.index) + p.dough.x,
        tip?.z ?? holeZ(p.index) + p.dough.z,
        tip?.y
      )
    unhook(p, cancel)
    this.picked = -1
  }
  private rupture(p: Portion, angle: number, volume: number) {
    const loss = Math.min(0.26 * p.amount, volume)
    p.amount -= loss
    p.tears = clamp(p.tears + loss * 2.65)
    const x = holeX(p.index),
      z = holeZ(p.index)
    for (let j = -1; j <= 1; j++) {
      const a = angle + 0.122 * j
      this.iron.deposit(x + 1.078 * Math.cos(a), z + 1.078 * Math.sin(a), loss * (j === 0 ? 0.56 : 0.22))
    }
  }
  // Commit actual travel, after the angular spring and adhesion are resolved.
  turn(i: number, quarterTurns: number, angle = Math.PI / 2) {
    const p = this.items[i]
    if (!p || !wet(p) || !quarterTurns) return ''
    const travel = Math.abs(quarterTurns)
    if (skin(p) < 0.045 && !p.turns) {
      this.rupture(p, angle, travel * 0.085)
      return 'まだ皮が薄く、生地が流れ出ました'
    }
    if (!p.turns) {
      p.firstTurn = p.heat
      p.pickAngle = p.dough.engaged ? p.dough.anchor : angle
      p.pickDirection = Math.sign(quarterTurns)
      const stuck = this.iron.attached(i)
      p.tears = clamp(p.tears + (1 - skin(p)) * 0.55 + (1 - p.oil) * 0.24 + stuck * 0.16)
    }
    const before = p.turns
    rollFrame(p.dough, quarterTurns, angle)
    p.orientation += quarterTurns
    if (!p.dough.engaged) p.dough.target = p.orientation
    // A second stroke from the opposite rim can undo the first one.
    // Only a new maximum tilt of the original top closes more of the ball.
    const tilt = Math.acos(clamp(p.dough.basis[4], -1, 1)) / (Math.PI / 2)
    p.turns = Math.max(p.turns, tilt > 1.94 ? 2 : tilt)
    if (before < 2 && p.turns > before) {
      p.amount += this.iron.fold(i, p.oil, before, p.turns, p.pickAngle, p.pickDirection)
    }
    if (p.heat < 290 && p.turns > 1) p.tears = Math.max(0, p.tears - 0.016 * travel)
    return ''
  }
  plate(i: number) {
    const p = this.items[i]
    if (!p || !canLift(p)) return '縁をすくって、もう少し丸くしてから運ぼう'
    p.plated = true
    if (this.served.length < boatSize) this.served.push(p)
    else this.waiting.push(p)
    const fresh = makePortion(i)
    this.items[i] = fresh
    this.iron.leave(i, clamp(p.tears + 0.34 + (p.heat > 430 ? 0.48 : 0)))
    this.oilState(i)
    return ''
  }
  nextBoat() {
    this.finished += this.served.length
    this.paint = []
    this.finishTime = 0
    this.served = this.waiting.splice(0, boatSize)
  }
}

export const labels = ['丸さ', '焼き色', '外カリ中トロ', '具材']
export function scores(p: Portion) {
  const tone = colors(p)
  const even = average(tone.map((x) => clamp(1 - Math.abs(x - 1) * 0.84)))
  const middle = smooth(165, 304, p.heat) * (1 - smooth(398, 580, p.heat))
  const covered = clamp(1 - 2 * Math.abs(depth(p) - 0.575))
  const filling = p.filling
  const balance = average(
    [filling.negi, filling.beni, filling.tenkasu].map((x) => clamp(x * 1.25) * (1 - 0.5 * smooth(1.2, 3, x)))
  )
  return [
    roundness(p),
    even,
    middle * (0.77 + 0.23 * p.oil - 0.17 * smooth(0.85, 1.65, p.oilMl)),
    0.7 * covered + 0.3 * balance,
  ].map((x) => Math.round(25 * x))
}
export function report(list: Portion[]) {
  const points = labels.map((_, i) => Math.round(average(list.map((p) => scores(p)[i]))))
  const total = points.reduce((s, v) => s + v, 0)
  const p = list.reduce((a, b) => (scores(a)[3] < scores(b)[3] ? a : b))
  const advice = [
    '油を縁まで引き、薄皮ができたら生地を寄せて早めに起こしましょう。',
    '同じ面が焦げる前に転がし、色の薄い部分を下にしてみましょう。',
    average(list.map((q) => q.heat)) < 310
      ? '中まで温まるよう、もう少し時間をかけて焼きましょう。'
      : '中のとろみを残すには、次は少し早めに舟皿へ。',
    !p.filling.tako
      ? 'たこを一切れずつ入れると、断面にきれいに現れます。'
      : p.takoAt < 30
        ? 'たこが底に沈みました。次は少し待ってから入れてみましょう。'
        : p.takoAt > 74
          ? 'たこが表面に残りました。生地がゆるいうちに入れてみましょう。'
          : '天かす・青ねぎ・紅しょうがをまんべんなく散らしましょう。',
  ]
  return {
    points,
    total,
    tip:
      Math.min(...points) >= 22
        ? 'こんがりとした焼き色と、きれいに丸い形。見事な焼き上がりです。'
        : advice[points.indexOf(Math.min(...points))],
  }
}

export function showcase() {
  const pan = new Pan()
  for (const p of pan.items) {
    const j = p.index
    p.amount = 1.56
    p.oil = 1
    p.takoAt = 40
    p.heat = 355
    p.age = 355
    p.firstTurn = 160
    p.turns = 2 + j * 2 + 0.22 * Math.sin(j * 5)
    p.orientation = p.turns
    rollFrame(p.dough, p.orientation, Math.PI / 2)
    p.tears = [0.11, 0.02, 0.08, 0.01, 0.03, 0.115, 0, 0.07][j % 8]
    p.contact = [137, 103, 127, 120, 111, 117].map((c, k) => c + 17 * Math.sin(41 * j + k * 9))
  }
  return pan
}
