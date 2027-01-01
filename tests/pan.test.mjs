import test from 'node:test'
import assert from 'node:assert/strict'
import { Pan, depth, colors, roundness, report, step, canLift } from '../src/simulation.ts'
import { holeX, holeZ, wellAt, halfWidth, edge, cellAt, wells } from '../src/iron.ts'
const at = (i, dx = 0, dz = 0) => [holeX(i) + dx, holeZ(i) + dz]
const sum = (a) => a.reduce((t, v) => t + v, 0)
const volume = (pan) => sum(pan.items.map((v) => v.amount)) + sum(pan.iron.liquid) + sum(pan.iron.crust)
function one() {
  const pan = new Pan()
  pan.grease(...at(0), 4)
  pan.pour(...at(0), 0.81)
  return pan
}
test('24穴の位置と完全に穴を外す座標を区別する', () => {
  assert.equal(wells, 24)
  for (let i = 0; i < wells; i++) assert.equal(wellAt(...at(i)), i)
  for (const p of [[0, 0], [9, 2], at(5, 1.1), at(21, 0, 1.11)]) assert.equal(wellAt(...p), -1)
})
test('注いだ量だけ増え、こぼした生地は隣の穴と鉄板へ流れる', () => {
  const pan = new Pan()
  pan.pour(...at(7), 0.011)
  assert.equal(pan.items[7].amount, 0.011)
  for (let i = 0; i < 60; i++) {
    pan.pour(...at(7, 0.58), 0.033)
    pan.advance(step)
  }
  pan.advance(5)
  assert.equal(pan.items[7].amount, 1)
  assert.ok(pan.items[8].amount > 0.14)
  assert.ok(pan.items[8].amount > pan.items[6].amount)
  assert.ok(sum(pan.iron.liquid) > 0.08)
  pan.advance(165)
  assert.ok(sum(pan.iron.crust) > 0.09)
  assert.ok(Math.abs(volume(pan) - 1.991) < 0.00001)
})
test('鉄板の端を越えてこぼれ、熱い部分だけ焼けて跡が残る', () => {
  const pan = new Pan()
  pan.pour(halfWidth, 0, 0.94)
  pan.advance(180)
  const outside = pan.iron.liquid.reduce((a, v, k) => a + (edge[k] > 0.4 ? v : 0), 0)
  assert.ok(outside > 0.1)
  assert.ok(sum(pan.iron.crust) > 0.01)
  assert.ok(pan.iron.crust.every((v, k) => edge[k] < 0.35 || !v))
  assert.ok(Math.abs(volume(pan) - 0.94) < 0.0001)
})
test('拭いた場所だけ汚れが減る。ピックの跡も局所的', () => {
  const pan = new Pan()
  for (const z of [0, 2.29, -2.29]) pan.pour(0, z, 0.35)
  pan.advance(130)
  const a = cellAt(0, 0),
    b = cellAt(0, 2.29),
    c = cellAt(0, -2.29)
  const crust = pan.iron.crust
  const old = [crust[a], crust[b], crust[c]]
  assert.ok(old.every((x) => x > 0))
  pan.scrape(0, 0, 0.074, 0)
  assert.ok(crust[a] < old[0])
  assert.equal(crust[b], old[1])
  for (let i = 0; i < 4; i++) pan.wipe(0, 2.29, 1)
  assert.ok(crust[b] < old[1] * 0.2)
  assert.equal(crust[c], old[2])
})
test('時間の刻み幅と早送りにかかわらず同じ火の通り', () => {
  const a = one(),
    b = one()
  a.power = b.power = 2
  for (let i = 0; i < 3600; i++) a.advance(1 / 60)
  for (let i = 0; i < 900; i++) b.advance(4 / 60)
  assert.equal(a.time, b.time)
  assert.deepEqual(a.items, b.items)
  assert.ok(Math.abs(a.time - 60) < step)
})
test('たこの位置、量、沈み具合と薬味の取りこぼし', () => {
  const pan = one()
  pan.pour(...at(1), 0.98)
  pan.pour(...at(2), 0.8)
  for (const [i, t] of [5, 40, 111].entries()) {
    pan.advance(t)
    pan.add(...at(i, 0.31, -0.2), 'tako')
  }
  const [bottom, middle, top] = pan.items.map(depth)
  assert.ok(bottom < 0.2 && middle > 0.5 && middle < 0.65 && top > 0.88)
  assert.ok(Math.abs(pan.items[1].bits[0].x - 0.31) < 1e-6)
  pan.add(...at(1, -0.33, 0.2), 'tako')
  assert.equal(pan.items[1].filling.tako, 2)
  assert.ok(pan.items[1].amount <= 0.79)
  assert.ok(sum(pan.iron.liquid) > 0.06)
  pan.add(...at(0, 1.13), 'negi')
  assert.equal(pan.loose.length, 1)
  for (let k = 0; k < 7; k++) pan.scrape(...at(0, 1.13 - k * 0.04), -0.04, 0)
  assert.equal(pan.loose.length, 0)
  assert.ok(pan.items[0].filling.negi > 0)
})
test('薄い皮は破れて流れる。半端な返しと逆回転で焼ける面が違う', () => {
  const pan = one(),
    p = pan.items[0]
  const before = roundness(p)
  assert.ok(pan.turn(0, 0.32))
  assert.ok(sum(pan.iron.liquid) > 0 && roundness(p) < before)
  assert.equal(p.turns, 0)
  pan.advance(165)
  assert.equal(pan.turn(0, -0.37), '')
  assert.equal(p.orientation, -0.37)
  assert.ok(!canLift(p))
  const prev = [...p.contact]
  pan.advance(20)
  assert.ok(p.contact[3] - prev[3] > p.contact[1] - prev[1])
  pan.turn(0, -1.53)
  assert.ok(canLift(p))
  pan.turn(0, 0.4)
  assert.equal(p.orientation, -1.5)
  assert.ok(canLift(p))
})
test('24個を続けて盛り付け、3舟のあとも同じ鉄板で焼ける', () => {
  const pan = new Pan()
  for (let i = 0; i < 24; i++) pan.pour(...at(i), 0.95)
  pan.advance(166)
  for (let i = 0; i < 24; i++) {
    pan.turn(i, 2.11)
    assert.equal(pan.plate(i), '')
    assert.ok(pan.plate(i))
  }
  const first = structuredClone(pan.served[0])
  assert.equal(pan.served.length, 8)
  assert.equal(pan.waiting.length, 16)
  assert.ok(pan.items.every((p) => p.amount === 0))
  pan.pour(...at(0), 0.56)
  pan.advance(30)
  assert.deepEqual(first, pan.served[0])
  for (let i = 0; i < 3; i++) {
    assert.equal(pan.served.length, 8)
    pan.nextBoat()
  }
  assert.equal(pan.finished, 24)
  assert.equal(pan.served.length, 0)
  assert.ok(sum(pan.iron.crust) > 0)
  assert.equal(pan.items[0].amount, 0.56)
  assert.ok(pan.items[0].age > 29)
})
test('火力、穴の位置と注ぎ始めの時差', () => {
  const hot = one(),
    cool = one()
  hot.power = 2
  cool.power = 0
  hot.pour(...at(1), 0.81)
  hot.advance(40)
  hot.pour(...at(7), 0.81)
  hot.advance(80)
  cool.advance(120)
  assert.ok(hot.items[0].heat > cool.items[0].heat * 2)
  assert.ok(hot.items[1].heat > hot.items[0].heat)
  assert.ok(hot.items[7].age < hot.items[1].age)
})
test('焼き方と具材を採点する', () => {
  const pan = one(),
    burn = one()
  pan.advance(43)
  for (const [kind, n] of [
    ['tako', 1],
    ['negi', 14],
    ['tenkasu', 18],
    ['beni', 9],
  ])
    for (let j = 0; j < n; j++) pan.add(...at(0), kind)
  pan.pour(...at(0), 0.48)
  for (const t of [170, 210, 249, 281, 318, 353]) {
    pan.advance(t - pan.time)
    pan.turn(0, 1)
  }
  assert.ok(Math.min(...colors(pan.items[0])) > 0.5)
  pan.plate(0)
  burn.advance(630)
  burn.turn(0, 2)
  assert.ok(Math.max(...colors(burn.items[0])) > 2)
  assert.ok(report(pan.served).total >= 87)
  assert.ok(report([burn.items[0]]).total < 40)
})
test('ピックで縁を短く起こしても全周を巻き取らない', () => {
  const pan = one()
  pan.pour(...at(0), 1.2)
  pan.advance(150)
  const p = pan.items[0]
  const before = sum(pan.iron.crust)
  pan.turn(0, 0.09, 0)
  const left = sum(pan.iron.crust)
  assert.ok(left > before * 0.4)
  pan.turn(0, 1.91)
  assert.ok(sum(pan.iron.crust) < left)
  assert.ok(p.amount > 1)
})
