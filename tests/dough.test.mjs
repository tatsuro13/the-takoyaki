import test from 'node:test'
import assert from 'node:assert/strict'
import { Pan, canLift } from '../src/simulation.ts'
import { holeX, holeZ } from '../src/iron.ts'
import { consistency } from '../src/dough.ts'

const i = 8,
  x = holeX(i),
  z = holeZ(i)
const rim = (angle, r = 0.85) => [x + Math.cos(angle) * r, z + Math.sin(angle) * r]
const sum = (values) => values.reduce((n, v) => n + v, 0)
const volume = (pan) =>
  pan.flow.airborne + sum(pan.items.map((v) => v.amount)) + sum(pan.iron.crust) + sum(pan.iron.liquid)
function prepare(heat = 166, oil = 1) {
  const pan = new Pan()
  pan.pour(x, z, 1)
  const p = pan.items[i]
  p.oil = oil
  p.heat = heat
  return { pan, p, d: p.dough }
}
// Drive the real pick path. Do not call the low-level rotation helper.
function stroke(pan, { angle = 0, frames = 32, divisions = frames, dir = 1, dt = 1 / 60 } = {}) {
  assert.ok(pan.hook(i, ...rim(angle)))
  const events = []
  for (let j = 1; j <= frames; j++) {
    const event = pan.movePick(...rim(angle + (dir * j * Math.PI) / (2 * divisions)), 0, 0, dt)
    if (event) events.push(event)
    pan.advance(dt)
  }
  return events
}
function settle(pan) {
  pan.release()
  pan.advance(0.66)
}
test('穴の中心には掛からず、縁を押すだけでも回らない。操作を中断すると力が抜ける', () => {
  const { pan, d, p } = prepare()
  assert.equal(pan.hook(i, x, z), false)
  assert.ok(pan.hook(i, ...rim(0)))
  pan.advance(0.33)
  settle(pan)
  assert.equal(p.orientation, 0)
  stroke(pan, { frames: 10, divisions: 20 })
  const angle = p.orientation
  assert.ok(angle > 0)
  pan.release(true)
  pan.advance(0.75)
  assert.equal(angle, p.orientation)
  assert.equal(pan.picked, -1)
  assert.ok(!d.held && !d.engaged && d.lift < 0.005 && d.stretch < 0.005)
})
test('生焼けではピックが抜け、破れた分だけ鉄板に流れ出す', () => {
  const { pan, p, d } = prepare(32)
  assert.deepEqual(stroke(pan), ['wet'])
  assert.equal(p.turns, 0)
  assert.ok(d.split > 0 && p.tears > 0 && p.amount < 1)
  assert.ok(sum(pan.iron.liquid) > 0)
  assert.ok(Math.abs(volume(pan) - 1) < 1e-6)
  settle(pan)
  assert.ok(Math.abs(volume(pan) - 1) < 1e-6)
})
test('同じ距離でも油の少ない半焼けの皮を急に引くと破れ、ゆっくりならはがれる', () => {
  const fast = prepare(110, 0),
    slow = prepare(110, 0)
  assert.deepEqual(stroke(fast.pan, { frames: 5 }), ['rip'])
  assert.deepEqual(stroke(slow.pan, { frames: 50 }), ['peel'])
  assert.ok(slow.d.bridge > 0 && slow.d.lift > 0.18)
  settle(fast.pan)
  settle(slow.pan)
  assert.equal(fast.p.turns, 0)
  assert.ok(slow.p.turns > 0.72 && slow.p.turns < 1)
  assert.ok(slow.d.lift < 0.005 && !slow.d.bridge)
})
test('油を引くと皮が早く外れ、油がないと伸びてから戻る', () => {
  const dry = prepare(116, 0),
    oil = prepare(116, 1)
  const path = { frames: 6, divisions: 16, dt: 0.035 }
  assert.deepEqual(stroke(dry.pan, path), [])
  assert.deepEqual(stroke(oil.pan, path), ['peel'])
  assert.equal(dry.p.orientation, 0)
  assert.ok(dry.d.stretch > 0.6 && oil.p.orientation > 0.1)
  settle(dry.pan)
  assert.ok(dry.p.turns === 0 && dry.d.stretch < 0.005)
})
test('縁とつながっている皮だけが返しに抵抗し、切ると軽くなる', () => {
  const { pan, d } = prepare()
  pan.iron.brush(x + 1.14, z, 0.75, (k) => (pan.iron.crust[k] = 0.001))
  const before = volume(pan)
  pan.hook(i, ...rim(0))
  const stuck = d.resistance
  pan.hook(i, ...rim(Math.PI))
  const free = d.resistance
  assert.ok(stuck > free + 0.3)
  pan.release()
  for (let j = -15; j <= 15; j++) pan.movePick(x + 1.145, z + j * 0.06, 0, 0.06, 0.015)
  pan.hook(i, ...rim(0))
  assert.ok(d.resistance < free + 0.03)
  assert.ok(Math.abs(volume(pan) - before) < 1e-6)
  pan.release(true)
  pan.advance(1.6)
  assert.equal(pan.flow.airborne, 0)
  assert.ok(Math.abs(volume(pan) - before) < 1e-6)
})
test('ピックを差した方向で持ち上がる面、鉄板に触れる面が変わる', () => {
  for (const [angle, face, opposite] of [
    [0, 5, 4],
    [Math.PI, 4, 5],
    [Math.PI / 2, 1, 3],
    [-Math.PI / 2, 3, 1],
  ]) {
    const { pan, p, d } = prepare()
    stroke(pan, { angle })
    settle(pan)
    assert.ok(d.basis[3] * Math.cos(angle) + d.basis[5] * Math.sin(angle) > 0.95)
    pan.advance(3)
    assert.ok(p.contact[face] > p.contact[opposite] + 2)
    assert.equal(canLift(p), false)
  }
})
test('右回りでも左回りでも、同じ縁からの二度返しで丸くなる。逆の縁では元に戻る', () => {
  for (const dir of [-1, 1]) {
    for (const angle of [0, Math.PI]) {
      const { pan, p, d } = prepare()
      stroke(pan, { dir })
      settle(pan)
      assert.ok(d.basis[3] > 0.95)
      stroke(pan, { dir, angle })
      settle(pan)
      assert.equal(canLift(p), angle === 0)
      assert.ok(angle === 0 ? d.basis[4] < -0.92 : d.basis[4] > 0.92)
    }
  }
})
test('中央に寄せる途中で左右にぶれても反転せず、離した後に慣性で進み収まる', () => {
  const { pan, p, d } = prepare()
  pan.hook(i, ...rim(0))
  for (let j = 1; j <= 12; j++) {
    pan.movePick(x + 0.85 - j * 0.052, z + 0.002 * (-1) ** j, 0, 0, 0.021)
    pan.advance(0.021)
    assert.ok(d.target >= 0)
  }
  const q = p.orientation
  assert.ok(q > 0 && d.lift > 0.1)
  settle(pan)
  assert.ok(p.orientation > q + 0.05 && d.lift < 0.005 && !d.velocity)
})
test('焼けた皮に追い生地をすると表面がゆるみ、時間とともに固まる', () => {
  const { pan, p, d } = prepare(255)
  stroke(pan)
  settle(pan)
  const initial = consistency(p).liquid
  pan.pour(x + 0.65, z, 0.24)
  const fresh = consistency(p).liquid
  assert.ok(fresh > initial + 0.2)
  pan.advance(0.1)
  assert.ok(d.waveX > 0)
  pan.advance(35)
  assert.ok(consistency(p).liquid < fresh * 0.3 && Math.abs(d.waveX) < 0.001)
})
test('張った皮を少し保つと伸びが増え、次のひと引きで軽くはがれる', () => {
  const quick = prepare(116, 0),
    pause = prepare(116, 0)
  for (const { pan } of [quick, pause]) stroke(pan, { frames: 6, divisions: 16, dt: 0.035 })
  pause.pan.advance(0.93)
  assert.ok(pause.d.stretch > quick.d.stretch + 0.06)
  assert.ok(!pause.p.turns)
  const tug = (pan) => pan.movePick(...rim((7 * Math.PI) / 32), 0, 0, 0.035)
  assert.equal(tug(quick.pan), '')
  assert.equal(tug(pause.pan), 'peel')
})
test('小さな半径の弧は縁を大きくなぞる場合よりも回転が少ない', () => {
  const roll = (r) => {
    const { pan, p } = prepare()
    pan.hook(i, ...rim(0, r))
    for (let k = 1; k <= 30; k++) {
      pan.movePick(...rim((k * Math.PI) / 60, r), 0, 0, 1 / 60)
      pan.advance(1 / 60)
    }
    settle(pan)
    return p.turns
  }
  assert.ok(roll(0.85) > roll(0.55) + 0.32)
})

function flick({
  speed = 5,
  oil = 1,
  face = -1,
  distance = 0.24,
  side = -1,
  steps = 6,
  wait = 0,
  cancel = false,
} = {}) {
  const { pan, p, d } = prepare(232, oil)
  pan.turn(i, 2, 0)
  if (face >= 0) p.contact[face] = 280
  const start = p.orientation
  assert.ok(pan.hook(i, x + side * 0.85, z))
  let rolls = 0
  const ds = distance / steps,
    dt = Math.abs(ds) / speed
  for (let j = 1; j <= steps; j++) {
    if (pan.movePick(x + side * (0.85 - ds * j), z, -side * ds, 0, dt) === 'roll') rolls++
  }
  pan.advance(wait)
  const before = p.orientation
  pan.release(cancel)
  const coast = d.coast
  pan.advance(1.25)
  return { angle: p.orientation - start, before: before - start, coast, rolls, d }
}

test('同じ短い距離でも弾く速さで回転が変わる。描画前に離した場合も惰性で進む', () => {
  const soft = flick({ speed: 0.4 }),
    quick = flick()
  assert.equal(quick.before, 0)
  assert.equal(quick.rolls, 1)
  assert.ok(soft.angle > 0.1 && quick.angle > 2 * soft.angle)
  assert.ok(quick.coast > 0.4 && quick.angle < 1.75)
  assert.equal(quick.d.velocity, 0)
  assert.equal(quick.d.coast, 0)
  for (const steps of [1, 4, 25]) assert.ok(Math.abs(flick({ steps }).angle - quick.angle) < 1e-7)
  assert.ok(flick({ side: 1 }).d.basis[3] * quick.d.basis[3] < 0)
})
test('丸い玉でもクリック、わずかな手ぶれ、外への引き抜きでは転がらない', () => {
  for (const distance of [0, 0.025, -0.12]) {
    const f = flick({ distance })
    assert.equal(f.rolls, 0)
    assert.equal(f.angle, 0)
  }
  const held = flick({ wait: 0.5 }),
    cancelled = flick({ cancel: true })
  assert.equal(held.coast, 0)
  assert.equal(cancelled.coast, 0)
  assert.equal(cancelled.angle, 0)
})
test('油で滑りが良くなり、下向きの面の焦げだけが短い弾きを止める', () => {
  const slick = flick({ distance: 0.2 }),
    dry = flick({ distance: 0.2, oil: 0 })
  const burnt = flick({ distance: 0.2, face: 2 })
  assert.ok(slick.angle > dry.angle && dry.angle > 0)
  assert.equal(burnt.angle, 0)
  assert.equal(flick({ distance: 0.2, face: 0 }).angle, slick.angle)
  assert.ok(flick({ distance: 0.48, face: 2 }).angle > 0)
})
test('皮を起こす途中で丸くなっても、弾きに変わるのは差し直してから', () => {
  const { pan, p, d } = prepare(189)
  pan.turn(i, 1.3, 0)
  stroke(pan)
  assert.ok(canLift(p))
  assert.equal(d.rolling, false)
  assert.equal(pan.picked, i)
  settle(pan)
  assert.ok(pan.hook(i, ...rim(0)))
  assert.equal(d.rolling, true)
})
