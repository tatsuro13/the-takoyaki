import assert from 'node:assert/strict'
import test from 'node:test'
import { Pan } from '../src/simulation.ts'
import { holeX, holeZ } from '../src/iron.ts'
import { opposition, gripFrame, pickContact, PickDrag } from '../src/pick.ts'

const eye = { x: 0, y: 20.84, z: 21.02 }
const i = 8
const x = holeX(i),
  z = holeZ(i)
const at = (a, b) => ({ x: x + a, z: z + b })
function setup() {
  const pan = new Pan()
  for (const n of [i, i + 1, i - 6]) {
    pan.pour(holeX(n), holeZ(n), 1)
    pan.items[n].heat = 165
    pan.items[n].oil = 1
  }
  const p = pan.items[i]
  const f = gripFrame(p, eye)
  const hit = (a, b, body = f, y = 0.03) => pickContact(at(a, b), { ...at(a, b), y }, body)
  const iron = (a, b) => pickContact(at(a, b), { ...at(a, b), y: 0 })
  return { p, pan, f, hit, iron, drag: new PickDrag() }
}
test('玉の奥の高い縁を狙うと、鉄板への投影が隣の穴でも手前の玉を選ぶ', () => {
  const { pan, p, drag } = setup()
  pan.turn(i, 2)
  const frame = gripFrame(p, eye)
  const point = { ...at(0, -0.64), y: 0.65 }
  const q = eye.y / (eye.y - point.y)
  const plane = { x: point.x * q, z: eye.z + (point.z - eye.z) * q }
  assert.ok(plane.z < z - 1.22)
  const hit = pickContact(plane, point, frame)
  assert.equal(hit.rim, true)
  assert.ok(drag.start(pan, hit))
  drag.move(pan, plane, 0, 0, 0.02, () => hit)
  assert.equal(pan.picked, i)
  assert.equal(p.dough.travel, 0)
  assert.equal(pan.items[i - 6].dough.held, false)
})
test('持ち上がった皮が移動しても止めているピックに回転を加えない', () => {
  const { drag, pan, p, hit } = setup()
  const patch = hit(0.8, 0.1)
  assert.ok(drag.start(pan, patch))
  p.dough.lift = 0.4
  p.dough.stretch = 0.4
  drag.move(pan, at(0.8, 0.1), 0, 0, 0.1, () => hit(0.8, 0.1, gripFrame(p, eye)))
  assert.equal(p.dough.travel, 0)
  assert.equal(p.dough.target, 0)
})
test('鉄板から短く内側に差し込むと掛かる。中心からの移動、接線方向の切り分けや長い掃除では掛からない', () => {
  const { drag, pan, hit, iron } = setup()
  assert.equal(drag.start(pan, iron(1.08, 0)), false)
  assert.equal(
    drag.move(pan, at(0.97, 0), -0.11, 0, 0.026, () => hit(0.97, 0)),
    'hook'
  )
  assert.equal(pan.picked, i)
  pan.release(true)
  assert.equal(drag.start(pan, hit(0, 0)), false)
  drag.move(pan, at(0.8, 0), 0.8, 0, 0.07, () => hit(0.8, 0))
  assert.equal(pan.picked, -1)
  drag.start(pan, iron(1, 0.1))
  drag.move(pan, at(0.99, 0.04), -0.01, -0.06, 0.01, () => hit(0.99, 0.04))
  assert.equal(pan.picked, -1)
  drag.start(pan, iron(1.06, -0.98))
  for (let j = 1; j <= 16; j++)
    drag.move(pan, at(1.06, -0.98 + j * 0.06), 0, 0.06, 0.02, () => iron(1.06, -0.98 + j * 0.06))
  drag.move(pan, at(0.93, 0), -0.13, 0, 0.02, () => hit(0.93, 0))
  assert.equal(pan.picked, -1)
})
test('平たい生地を起こした手では隣の生地に掛け直さない', () => {
  const { drag, pan, hit, iron } = setup()
  drag.start(pan, hit(0.85, 0))
  drag.move(pan, at(1.28, 0), 0.43, 0, 0.04, () => iron(1.28, 0))
  assert.equal(pan.picked, -1)
  drag.move(pan, at(1.46, 0), 0.18, 0, 0.04, () => hit(1.46, 0, gripFrame(pan.items[i + 1], eye)))
  assert.equal(pan.picked, -1)
  assert.equal(pan.items[i + 1].dough.travel, 0)
})
test('生地の糸はピックを抜いた立体上の点から伸びる', () => {
  const { pan, drag, hit } = setup()
  drag.start(pan, hit(0.75, 0))
  const point = { ...at(0.735, 0.28), y: 0.27 }
  pan.release(false, point)
  const { x, y, z } = pan.flow.pin.top
  assert.deepEqual({ x, y, z }, point)
})

test('二本の先が同じ玉の向かい合う縁にあるときだけ支点ができる', () => {
  const { pan, hit, iron, drag, p } = setup()
  const start = hit(0.8, 0)
  assert.equal(opposition(start, hit(-0.8, 0)), 1)
  assert.equal(opposition(start, hit(0.63, 0.31)), 0)
  assert.equal(opposition(start, hit(-0.15, 0)), 0)
  assert.equal(opposition(start, hit(1.49, 0, gripFrame(pan.items[i + 1], eye))), 0)
  assert.equal(opposition(start, iron(-0.8, 0)), 0)
  drag.lookup = ({ x: u, z: v }) => (u < x - 0.75 ? iron(u - x, v - z) : hit(u - x, v - z))
  drag.start(pan, start)
  assert.ok(p.dough.support > 0 && p.dough.support < 1)
  assert.ok(p.dough.supportX < -0.65 && p.dough.supportX > -0.71)
  drag.lookup = () => iron(-0.8, 0)
  drag.brace(pan)
  assert.equal(p.dough.support, 0)
})

test('左右どちらも二本なら短い引きで皮がはがれる。押すだけでは回らず、抜くと支えが消える', () => {
  for (const side of [-1, 1])
    for (const paired of [true, false]) {
      const { pan, hit, p, drag } = setup()
      drag.paired = paired
      drag.lookup = ({ x: u, z: v }) => hit(u - x, v - z)
      assert.equal(drag.start(pan, hit(side * 0.8, 0)), true)
      assert.equal(p.dough.support, Number(paired))
      pan.advance(0.05)
      assert.equal(p.orientation, 0)
      const entry = drag.move(pan, at(side * 0.7, 0), -side * 0.1, 0, 0.15, () => hit(side * 0.7, 0))
      assert.equal(entry, paired ? 'peel' : '')
      assert.equal(p.dough.engaged, paired)
      pan.release(true)
      assert.equal(p.dough.support, 0)
      assert.equal(p.dough.target, 0)
    }
})

test('置いた支点で回転軸が変わる。支える手だけを動かしても皮は回らない', () => {
  const { pan, hit, p, drag } = setup()
  drag.lookup = ({ x: u, z: v }) => hit(u - x, v - z)
  drag.start(pan, hit(0.8, 0))
  drag.pinned = at(0.75, 0.1)
  drag.brace(pan)
  assert.equal(p.dough.support, 0)
  drag.pinned = at(-0.65, 0.43)
  drag.brace(pan)
  assert.ok(p.dough.support > 0)
  assert.equal(p.dough.target, 0)
  drag.move(pan, at(0.49, 0), -0.31, 0, 0.2, () => hit(0.49, 0))
  const { target, axis } = p.dough
  assert.ok(target > 0 && axis < -0.1)
  drag.pinned = at(-0.7, -0.28)
  drag.brace(pan)
  assert.equal(p.dough.target, target)
  assert.equal(p.dough.axis, axis)
})

test('二本で挟んでも焼けていない生地は抜けて流れる', () => {
  const { pan, p, drag, hit } = setup()
  p.heat = 35
  drag.lookup = ({ x: u, z: v }) => hit(u - x, v - z)
  drag.start(pan, hit(0.81, 0))
  assert.equal(
    drag.move(pan, at(0.36, 0), -0.45, 0, 0.05, () => hit(0.36, 0)),
    'wet'
  )
  assert.equal(p.dough.support, 0)
  assert.equal(p.dough.torn, true)
  pan.advance(0.5)
  assert.equal(p.orientation, 0)
})

// The callback models visibility at the tip, separately from the iron
// plane. A real well may be empty, partially baked, or occluded.
function row({ raw = -1, hidden = -1, gap = -1 } = {}) {
  const pan = new Pan(),
    drag = new PickDrag()
  const events = []
  for (let j = 0; j < 6; j++) {
    if (j === gap) continue
    pan.pour(holeX(j), holeZ(j), 1)
    const p = pan.items[j]
    p.heat = 170
    p.oil = 1
    if (j !== raw) pan.turn(j, 2)
  }
  function hit(x) {
    const ball = pan.items.find((p) => p.amount && p.index !== hidden && Math.abs(holeX(p.index) - x) < 0.91)
    const plane = { x, z: holeZ(0) }
    return pickContact(plane, { ...plane, y: ball?.amount ? 0.35 : 0 }, ball && gripFrame(ball, eye))
  }
  let tip = 0
  const start = (x) => {
    tip = x
    drag.start(pan, hit(tip))
  }
  const move = (x) => {
    const n = Math.ceil(Math.abs(x - tip) / 0.06),
      dx = (x - tip) / n
    for (let k = 0; k < n; k++) {
      tip += dx
      const event = drag.move(pan, { x: tip, z: holeZ(0) }, dx, 0, Math.abs(dx) / 9, () => hit(tip))
      if (event) events.push([pan.picked, event])
    }
  }
  return { pan, drag, events, start, move, hit }
}

test('押したまま一列を左右どちらにも返せる。往復で二重に弾かず、次の押下で再び掛かる', () => {
  for (const dir of [1, -1]) {
    const { pan, drag, start, move, events } = row()
    const order = dir === 1 ? [0, 1, 2, 3, 4, 5] : [5, 4, 3, 2, 1, 0]
    const a = holeX(order[0]) - dir * 0.8,
      b = holeX(order.at(-1)) + dir * 0.9
    start(a)
    move(b)
    assert.equal(pan.picked, -1)
    assert.ok(drag.sweeping)
    move(a)
    assert.deepEqual(
      events.filter(([, v]) => v === 'roll').map(([id]) => id),
      order
    )
    pan.advance(1.2)
    assert.ok(pan.items.slice(0, 6).every((p) => p.orientation > 2.6))
    drag.reset()
    assert.equal(drag.sweeping, false)
    start(a)
    move(a + dir * 0.34)
    assert.equal(pan.picked, order[0])
    assert.equal(events.at(-1)[1], 'roll')
  }
})
test('列の途中の空き穴、まだ平たい生地、見えていない玉は飛ばして次の縁で掛かる', () => {
  const { pan, start, move, events } = row({ gap: 1, raw: 2, hidden: 4 })
  start(holeX(0) - 1.12)
  move(holeX(5) + 0.3)
  pan.advance(1.2)
  assert.deepEqual(
    events.filter(([, v]) => v === 'roll').map(([id]) => id),
    [0, 3, 5]
  )
  assert.equal(pan.items[2].turns, 0)
  assert.equal(pan.items[2].tears, 0)
  assert.equal(pan.items[4].orientation, 2)
  assert.equal(pan.items[1].amount, 0)
  assert.equal(pan.picked, -1)
})

test('列をなぞると支えも次の玉に移り、前の玉からは外れる', () => {
  const { pan, drag, start, move, hit } = row()
  drag.lookup = (point) => hit(point.x)
  start(holeX(0) - 0.8)
  for (let j = 0; j < 6; j++) {
    move(holeX(j) - 0.72)
    assert.equal(pan.picked, j)
    assert.equal(drag.support.id, j)
    assert.equal(pan.items[j].dough.support, 1)
    assert.equal(pan.items.filter((p) => p.dough.support).length, 1)
  }
  pan.release()
  drag.reset()
  assert.ok(pan.items.every((p) => !p.dough.support))
  assert.equal(drag.support, undefined)
})

function readyPair() {
  const { pan, p, drag } = setup()
  pan.turn(i, 2)
  const frame = gripFrame(p, eye)
  const aim = (a, b = 0) => ({ x: frame.x + a / frame.scale, z: frame.z + b / frame.scale })
  drag.lookup = (pt) => pickContact(pt, { ...pt, y: 0.3 }, frame)
  return { pan, p, drag, aim, face: (a, b) => drag.lookup(aim(a, b)) }
}

test('中央でつかむと両縁に掛かり、別の玉を横切っても一つだけ舟に載る', () => {
  const { pan, p, drag, face, aim } = readyPair()
  assert.equal(drag.start(pan, face(0)), true)
  assert.equal(pan.carried, i)
  assert.equal(pan.picked, -1)
  assert.equal(drag.carrying.id, i)
  assert.equal(drag.sweeping, false)
  const before = p.heat
  const next = pan.items[i + 1]
  const heat = next.heat
  pan.advance(0.8)
  assert.equal(p.heat, before)
  assert.ok(next.heat > heat)
  assert.equal(
    drag.move(pan, aim(2.2), 2.2, 0, 0.08, () => assert.fail('運搬中に掛け直した')),
    ''
  )
  assert.equal(pan.hook(i + 1, holeX(i + 1) + 0.7, z), false)
  assert.equal(pan.putDown(true), true)
  assert.equal(pan.putDown(true), false)
  assert.deepEqual(pan.served, [p])
  assert.equal(pan.carried, -1)
  assert.equal(next.orientation, 0)
  assert.equal(pan.items[i].amount, 0)
})

test('両縁の静止で持ち上げる。舟皿の外で離すと同じ焼き面で元の穴に戻る', () => {
  const { pan, p, drag, face } = readyPair()
  const orientation = p.orientation
  assert.ok(drag.start(pan, face(-0.76)))
  assert.equal(drag.hold(pan, 200), false)
  assert.equal(drag.hold(pan, 400), true)
  assert.equal(pan.picked, -1)
  assert.equal(pan.carried, i)
  assert.equal(p.dough.held, false)
  assert.equal(pan.putDown(false), false)
  drag.reset()
  assert.equal(pan.carried, -1)
  assert.equal(pan.items[i], p)
  assert.equal(p.orientation, orientation)
  assert.equal(pan.served.length, 0)
  assert.ok(drag.start(pan, face(0.81)))
})

test('片手、平たい生地、支点が同じ側か他の穴の場合は持ち上がらない', () => {
  const raw = setup()
  raw.drag.lookup = ({ x: u, z: v }) => raw.hit(u - x, v - z)
  raw.drag.start(raw.pan, raw.hit(0.8, 0))
  assert.equal(raw.drag.hold(raw.pan, 500), false)
  assert.equal(raw.pan.lift(i), false)
  const { pan, drag, face, aim } = readyPair()
  drag.paired = false
  drag.start(pan, face(0))
  assert.equal(pan.carried, -1)
  drag.start(pan, face(0.8))
  assert.equal(drag.hold(pan, 750), false)
  pan.release(true)
  drag.paired = true
  drag.pinned = aim(0.73, 0.12)
  drag.start(pan, face(0.8))
  assert.equal(drag.hold(pan, 750), false)
  pan.release(true)
  const center = face(0)
  drag.lookup = () => raw.hit(1.49, 0, gripFrame(pan.items[i + 1], eye))
  drag.start(pan, center)
  assert.equal(pan.carried, -1)
})

test('すでに弾いた玉や連続返しで触った次の玉は立ち止まってもつかまない', () => {
  const { pan, drag, start, move, hit } = row()
  drag.lookup = (pos) => hit(pos.x)
  start(holeX(0) - 0.8)
  move(holeX(0) - 0.59)
  assert.equal(drag.hold(pan, 500), false)
  move(holeX(1) - 0.87)
  assert.equal(pan.picked, 1)
  assert.equal(drag.hold(pan, 950), false)
  assert.equal(pan.carried, -1)
})

test('二本目の指で反対側を押さえると、待たずに挟んで運べる', () => {
  const { pan, drag, face, aim } = readyPair()
  drag.start(pan, face(0.8))
  drag.pinned = aim(-0.74, 0.14)
  drag.brace(pan)
  assert.equal(drag.hold(pan, 40, true), true)
  assert.equal(pan.carried, i)
  assert.ok(drag.carrying.z < 0)
})
