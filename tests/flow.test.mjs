import test from 'node:test'
import assert from 'node:assert/strict'
import { Pan, step } from '../src/simulation.ts'
import { holeX, holeZ, halfDepth, edge, gx, gz } from '../src/iron.ts'

const index = 14,
  x = holeX(index),
  z = holeZ(index)
const sum = (values) => values.reduce((a, b) => a + b, 0)
function total(pan) {
  return sum(pan.items.map((p) => p.amount)) + sum(pan.iron.liquid) + sum(pan.iron.crust) + pan.flow.airborne
}
function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 0.000002, actual + ' ≠ ' + expected)
}
function dip(heat) {
  const pan = new Pan()
  pan.pour(x, z, 0.95)
  pan.items[index].heat = heat
  pan.hook(index, x + 0.74, z)
  pan.release()
  return pan
}
test('糸が伸びてくびれ、切れた滴が重力で加速して穴へ戻る', () => {
  const pan = dip(130)
  const f = pan.flow
  pan.advance(0.15)
  const b = f.pin
  assert.ok(b.span > 1 && b.top.y > b.bead.y && b.bead.y > b.foot.y)
  const neck = b.neck
  pan.advance(0.16)
  assert.ok(b.neck > neck && b.split === 0)
  pan.advance(0.25)
  assert.ok(b.split > 0 && b.volume > 0)
  pan.advance(0.2)
  const drop = f.falling[0]
  const y = drop.y,
    vy = drop.vy
  pan.advance(step)
  assert.ok(drop.y < y && drop.vy < vy)
  close(total(pan), 0.95)
  pan.advance(1)
  assert.equal(f.airborne, 0)
  close(pan.items[index].amount, 0.95)
  assert.ok(!f.pin && !f.impacts.length)
})
test('半焼けは長く糸を引く。生の生地や速い横移動では早く切れる。焼き固まると付かない', () => {
  const raw = dip(0),
    warm = dip(128),
    fast = dip(128),
    dry = dip(308)
  assert.ok(!dry.flow.pin)
  fast.flow.track(x + 2.3, z + 0.22)
  for (const p of [raw, warm, fast]) p.advance(0.31)
  assert.ok(raw.flow.pin.split > 0 && fast.flow.pin.split > 0)
  assert.equal(warm.flow.pin.split, 0)
  fast.advance(1)
  assert.ok(fast.items[index + 1].amount > 0)
  close(total(fast), 0.95)
})
test('糸を鉄板側に引くと、切れた分の生地が縁に垂れ、加熱される', () => {
  const pan = dip(125)
  pan.flow.track(x + 1.135, z + 0.62)
  for (let i = 0; i < 40; i++) {
    pan.advance(step)
    close(total(pan), 0.95)
  }
  assert.ok(sum(pan.iron.liquid) > 0)
  pan.advance(100)
  assert.ok(sum(pan.iron.crust) > 0)
  close(total(pan), 0.95)
})
test('容器を傾けた分だけ時間差で落ち、注ぎ口に残った一滴を次の穴へ運べる', () => {
  const pan = new Pan(),
    f = pan.flow
  for (let i = 0; i < 15; i++) {
    f.dispense(x, z, step)
    pan.advance(step)
    close(total(pan), (i + 1) * 1.045 * step)
    if (!i) assert.ok(pan.items[index].amount === 0 && f.falling.length > 0)
  }
  f.stopPour()
  f.track(holeX(index + 1), z)
  pan.advance(0.24)
  assert.ok(f.threads[0].kind === 'spout' && !f.pouring)
  pan.advance(1)
  assert.ok(pan.items[index + 1].amount > 0.005)
  assert.equal(f.airborne, 0)
  close(total(pan), 0.5225)
})
test('皮を持ち上げると縁にも糸が残る。持ち替えても飛んだ滴を消さない', () => {
  const pan = new Pan()
  pan.pour(x, z, 1)
  const p = pan.items[index]
  p.heat = 160
  p.oil = 1
  pan.hook(index, x + 0.85, z)
  for (let i = 1; i <= 14; i++) {
    const a = i * 0.068
    pan.movePick(x + 0.85 * Math.cos(a), z + 0.85 * Math.sin(a), 0, 0, step)
    pan.advance(step)
  }
  assert.ok(pan.flow.threads.some((b) => b.kind === 'lip' && b.span > 0.05))
  pan.release()
  pan.advance(0.13)
  pan.flow.dropTool('pick')
  assert.ok(!pan.flow.pin && pan.flow.falling.length)
  close(total(pan), 1)
  pan.advance(2)
  assert.equal(pan.flow.airborne, 0)
  close(total(pan), 1)
})
test('鉄板を越えた生地が縁で垂れ、作業台に落ちる。残った筋を拭き取れる', () => {
  const pan = new Pan()
  pan.pour(1.5, halfDepth, 0.96)
  pan.advance(0.3)
  assert.ok(pan.flow.threads.some((b) => b.kind === 'rim'))
  close(total(pan), 0.96)
  pan.advance(16)
  assert.equal(pan.flow.airborne, 0)
  assert.ok(pan.iron.liquid.some((v, k) => edge[k] > 0.4 && v > 0.0001))
  assert.ok(pan.iron.trails.size > 0)
  close(total(pan), 0.96)
  for (const k of [...pan.iron.trails.keys()]) pan.wipe(gx(k), gz(k), 2)
  assert.equal(pan.iron.trails.size, 0)
})
test('描画が毎秒30回でも120回でも、糸の形と落ちる場所が一致する', () => {
  const slow = dip(125),
    fast = dip(125)
  for (const p of [slow, fast]) p.flow.track(x + 1.12, z + 0.38)
  for (let j = 0; j < 37; j++) {
    slow.advance(step)
    for (let i = 0; i < 4; i++) fast.advance(step / 4)
    assert.deepEqual(slow.flow, fast.flow)
  }
  assert.deepEqual(slow.iron.liquid, fast.iron.liquid)
  assert.deepEqual(slow.items, fast.items)
})
