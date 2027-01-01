import test from 'node:test'
import assert from 'node:assert/strict'
import { Pan, nozzleSpacing, makePortion } from '../src/simulation.ts'
import { filmMl, holeX, holeZ } from '../src/iron.ts'
import { bubbleStage, crown } from '../src/boil.ts'
import { Drizzle } from '../src/drizzle.ts'
const x = holeX(8),
  z = holeZ(8)
const close = (a, b, eps = 1e-5) => assert.ok(Math.abs(a - b) < eps, a + ' ≠ ' + b)
const oilTotal = (pan) => pan.iron.oil.reduce((acc, m) => acc + m * filmMl, 0)
test('火が通ると中央が膨らみ、蒸気が抜けると泡が減る。生地量は変わらない', () => {
  const pan = new Pan(),
    p = pan.items[8]
  pan.pour(x, z, 0.93)
  pan.advance(5)
  assert.equal(crown(p, 0, 0), 0)
  pan.advance(82)
  assert.ok(p.boil.activity > 0.9 && p.boil.vents > 0)
  const height = crown(p, 0, 0)
  assert.ok(height > 0.079 && height > crown(p, 0.89, 0))
  pan.advance(57)
  assert.ok(crown(p, 0, 0) > height)
  pan.advance(66)
  assert.ok(p.boil.activity < 0.02)
  pan.turn(8, 1)
  pan.advance(2)
  assert.ok(crown(p, 0, 0) < 0.01)
  close(p.amount, 0.93)
})
test('気泡は膨らんでから開き、波紋、噴き口の順に消える', () => {
  assert.ok(bubbleStage(0.52).cap > bubbleStage(0.22).cap)
  assert.equal(bubbleStage(0.55).opening, 0)
  assert.equal(bubbleStage(0.63).cap, 0)
  assert.ok(bubbleStage(0.63).wave > 0.95 && bubbleStage(0.63).opening > 0.95)
  assert.ok(!bubbleStage(0.9).wave && bubbleStage(0.9).opening > 0)
  assert.equal(bubbleStage(1).opening, 0)
})
test('強火は弱火より早く膨らむ。早送りでも泡と膨らみは一致', () => {
  const heat = (power, steps) => {
    const pan = new Pan()
    pan.power = power
    pan.pour(x, z, 0.91)
    for (let i = 0; i < steps; i++) pan.advance(62 / steps)
    return pan.items[8].boil
  }
  const slow = heat(0, 1),
    fast = heat(2, 1)
  assert.ok(fast.activity > slow.activity && fast.puff > slow.puff)
  assert.deepEqual(fast, heat(2, 620))
})
test('油引きは強さと滞在時間で量が変わる。乾いたら止まり、補充後に再び塗れる', () => {
  const coat = (pressure, dt) => {
    const pan = new Pan()
    pan.pressure = pressure
    pan.coat(x, z, dt, 0.3)
    close(oilTotal(pan) + pan.padMl, pan.padCapacity)
    return pan
  }
  const strong = coat(0.94, 0.36),
    light = coat(0.2, 0.36)
  assert.ok(strong.items[8].coverage > light.items[8].coverage)
  assert.ok(oilTotal(strong) > oilTotal(light))
  assert.ok(oilTotal(strong) > oilTotal(coat(0.94, 0.04)))
  strong.coat(x, z, 40, 0)
  assert.equal(strong.padMl, 0)
  const prev = oilTotal(strong)
  strong.coat(x, z, 0.4, 0.4)
  close(oilTotal(strong), prev)
  strong.refill()
  strong.coat(x, z, 0.4, 0.4)
  assert.ok(oilTotal(strong) > prev)
})
test('側面の余分な油が底に落ちても総量は保存され、生地の流れと混ざらない', () => {
  const pan = new Pan(),
    p = pan.items[8]
  pan.coat(x + 0.73, z, 1.41, 0)
  const total = oilTotal(pan),
    pool = p.pool
  pan.pour(0, 0, 0.21)
  pan.advance(4)
  assert.ok(p.pool > pool + 0.025)
  close(oilTotal(pan), total)
  const sum = (a) => a.reduce((s, b) => s + b, 0)
  close(sum(pan.items.map((p) => p.amount)) + sum(pan.iron.liquid) + sum(pan.iron.crust), 0.21)
  pan.wipe(x, z, 2)
  assert.ok(oilTotal(pan) < total && pan.items[8].pool < 0.01)
})
test('塗り残した側からピックを差すと抵抗が大きい', () => {
  const pan = new Pan()
  pan.coat(x + 0.8, z, 0.6, 0.38)
  pan.pour(x, z, 0.9)
  pan.advance(125)
  pan.hook(8, x + 0.81, z)
  const oiled = pan.items[8].dough.adhesion
  pan.hook(8, x - 0.81, z)
  assert.ok(pan.items[8].dough.adhesion > oiled)
})
const plane = (x, z) => ({ id: 0, p: { x, z, y: 1 }, normal: { x: 0, y: 1, z: 0 } })
function mayo(steps, triple = true) {
  const pan = new Pan(),
    s = new Drizzle()
  pan.served.push(makePortion(0))
  pan.triple = triple
  pan.straight = true
  s.begin(pan, 0, 0)
  for (let i = 1; i <= steps; i++)
    s.apply(pan, 'mayo', (4 * i) / steps, 0.12 * Math.sin((i / steps) * 4), 0.31 / steps, plane)
  return { pan, s }
}
test('3本口の直線は等間隔。高速に横切っても入力の刻み方に依存しない', () => {
  const { pan } = mayo(1),
    many = mayo(75).pan
  assert.equal(pan.paint.length, many.paint.length)
  assert.equal(new Set(pan.paint.map((d) => d.line)).size, 3)
  pan.paint.forEach((d, i) => {
    close(d.x, many.paint[i].x)
    close(d.z, ((i % 3) - 1) * nozzleSpacing)
    if (i > 2) close(d.x - pan.paint[i - 3].x, 0.034)
  })
})
test('1本口、絞る太さ、止めたときの盛り上がり、ひと塗りの取り消しを区別', () => {
  const { pan, s } = mayo(13, false)
  assert.equal(new Set(pan.paint.map((d) => d.line)).size, 1)
  const prev = pan.paint.length
  const thin = pan.paint[0].size
  pan.amounts.mayo = 1
  s.begin(pan, 0, 0)
  s.apply(pan, 'mayo', 2, 0, 0.1, plane)
  const thick = pan.paint.at(-1).size
  assert.ok(thick > thin)
  for (let j = 0; j < 22; j++) s.apply(pan, 'mayo', 2, 0, 0.04, plane)
  assert.ok(pan.paint.at(-1).size > thick)
  pan.undo()
  assert.equal(pan.paint.length, prev)
  assert.equal(pan.served[0].topping.mayo, prev)
  s.begin(pan, 0, 0)
  s.apply(pan, 'sauce', 1, 2, 0.2, plane)
  assert.ok(pan.served[0].topping.sauce)
  pan.undo()
  assert.equal(pan.served[0].topping.sauce, 0)
  pan.nextBoat()
  assert.deepEqual(pan.paint, [])
})
