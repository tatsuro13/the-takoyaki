import test from 'node:test'
import assert from 'node:assert/strict'
import { SauceFilm, columns, rows } from '../src/sauce.ts'
import { Runoff, dropY, floorY, footprint } from '../src/runoff.ts'
import { Drizzle, bandWidth } from '../src/drizzle.ts'
import { makePortion, Pan } from '../src/simulation.ts'

function pour(count, amount = 0.62, polar = 0.85, angle = 0) {
  return Array.from({ length: count }, () => ({
    id: 0,
    kind: 'sauce',
    when: 0,
    stroke: 1,
    line: 4,
    nx: Math.sin(polar) * Math.cos(angle),
    ny: Math.cos(polar),
    nz: Math.sin(polar) * Math.sin(angle),
    size: bandWidth(amount),
  }))
}
function measure(film) {
  let volume = 0,
    moment = 0,
    area = 0
  for (let j = 0; j < rows; j++) {
    const a = ((j + 0.5) * Math.PI) / rows
    for (let i = 0; i < columns; i++) {
      const depth = film.depth[j * columns + i]
      assert.ok(depth >= 0 && Number.isFinite(depth))
      const mass = depth * Math.sin(a)
      if (depth > 0) area += Math.sin(a)
      volume += mass
      moment += mass * Math.cos(a)
    }
  }
  return { volume, area, y: volume ? moment / volume : 0 }
}

function liquid(film) {
  const { outlets, falling } = film.runoff
  const skin = measure(film).volume * film.cellVolume
  const hanging = outlets.reduce((sum, o) => sum + o.volume, 0)
  const boat = outlets.reduce((sum, o) => sum + o.pool.volume, 0)
  const air = falling.reduce((sum, d) => sum + d.volume, 0)
  return { skin, hanging, boat, air, total: skin + hanging + air + boat }
}

test('ソースは下端に集まり、焼き皮に薄い膜を残す。付着した総量は保たれる', () => {
  const film = new SauceFilm(0.93, 4)
  const dots = pour(8)
  film.update(dots, 0, 0)
  const before = measure(film)
  const peak = film.depth.indexOf(Math.max(...film.depth))
  film.update(dots, 0, 4)
  const after = measure(film)
  const state = liquid(film)
  assert.ok(state.hanging > 0)
  assert.equal(state.boat + state.air, 0)
  assert.ok(Math.abs(1 - (state.skin + state.hanging) / (before.volume * film.cellVolume)) < 1e-5)
  assert.ok(after.y < before.y - 0.1)
  assert.ok(film.depth[peak] > 0.05)
  assert.equal(film.update(dots, 0, 5), false)
})
test('少量の一滴は流れず、大量だと広がる。玉の頂点と経度の継ぎ目で途切れない', () => {
  const light = new SauceFilm(1, 7)
  const dot = pour(1, 0.1, 0)
  light.update(dot, 0, 0)
  const first = light.depth.slice()
  assert.ok(first.slice(0, columns).every((v) => v > 0))
  light.update(dot, 0, 3)
  assert.deepEqual(first, light.depth)
  assert.equal(light.runoff.outlets.length, 0)
  const heavy = new SauceFilm(1, 7)
  heavy.update(pour(2, 0.8), 0, 0)
  assert.ok(measure(heavy).area > measure(light).area)
  const i = Math.floor((0.85 * rows) / Math.PI) * columns
  assert.ok(heavy.depth[i] > 0 && Math.abs(heavy.depth[i] - heavy.depth[i + columns - 1]) < 1e-6)
})

test('ソースと薬味を戻すと、時刻の進め方に関係なく前の膜と影に戻る', () => {
  const original = pour(6)
  const extra = pour(9, 0.8, 1.11, 1).map((d) => ({ ...d, when: 0.31, stroke: 2 }))
  const film = new SauceFilm(0.9, 3)
  const all = [...original, ...extra, { ...extra[0], kind: 'bonito', size: 1, stroke: 3 }]
  film.update(original, 0, 0.1)
  film.update(all, 0, 0.99)
  const pixels = new Uint8Array(4 * rows * columns)
  film.write(pixels, 0)
  assert.ok(pixels.some((v, i) => i % 4 === 1 && v > 0))
  film.update(original, 0, 1.2)
  const reference = new SauceFilm(0.9, 3)
  for (let i = 0; i <= 72; i++) reference.update(original, 0, i / 60)
  assert.deepEqual(film.depth, reference.depth)
  film.write(pixels, 0)
  assert.ok(!pixels.some((v, i) => i % 4 === 1 && v > 0))
  film.update([], 0, 1.2)
  film.write(pixels, 0)
  assert.ok(!pixels.some(Boolean))
})
test('止めたマヨの量を変えてもソースは増えず、別の玉には移らない', () => {
  const film = new SauceFilm(0.86, 0)
  const dots = pour(4)
  const bead = { ...dots[0], kind: 'mayo', stroke: 2, line: 8, size: 0.02 }
  const history = [...dots, bead]
  film.update(history, 0, 0)
  const before = film.depth.slice()
  history[4] = { ...bead, size: 0.09 }
  film.update(history, 0, 0)
  assert.deepEqual(film.depth, before)
  const next = new SauceFilm(0.86, 1)
  next.update(history, 1, 0)
  assert.equal(measure(next).volume, 0)
})
test('薬味は絞ったマヨの上に積もり、取り消した後の高さはリセットされる', () => {
  const pan = new Pan(),
    dr = new Drizzle()
  pan.served.push(makePortion(0))
  pan.triple = false
  const hit = () => ({ id: 0, p: { x: 0, y: 1, z: 0 }, normal: { x: 0, y: 1, z: 0 } })
  function squeeze(kind, time) {
    dr.begin(pan, 0, 0)
    dr.apply(pan, kind, 0, 0, time, hit)
  }
  squeeze('mayo', 0.2)
  squeeze('bonito', 0.12)
  const height = pan.paint[1].release.bed
  assert.ok(height > 0 && pan.paint.at(-1).release.bed > height)
  pan.undo()
  pan.undo()
  squeeze('aonori', 0.05)
  assert.equal(pan.paint[0].release.bed, 0)
})

test('かつお節の影は着地してから付き、落下中に取り消すと残らない', () => {
  const dot = { ...pour(1)[0], kind: 'bonito', size: 1, release: { duration: 0.4 } }
  const film = new SauceFilm(1, 6)
  const pixels = new Uint8Array(rows * columns * 4)
  const shadow = (paint, time) => {
    film.update(paint, 0, time)
    film.write(pixels, 0)
    return pixels.some((v, i) => i % 4 === 1 && v > 0)
  }
  assert.equal(shadow([dot], 0.3), false)
  assert.equal(shadow([], 0.33), false)
  assert.equal(shadow([], 0.5), false)
  const second = { ...dot, when: 0.52 }
  assert.equal(shadow([second], 0.6), false)
  assert.equal(shadow([second], 0.97), true)
})

test('下端の滴が切れて加速し、舟皿に触れてからたまりが育つ', () => {
  const flow = new Runoff(() => ({ x: 0, y: 0.21, z: 0.95 }))
  flow.feed(0, 1, -0.2, 0.002, 0.27, 0)
  const tip = flow.outlets[0]
  assert.ok(tip.due > 0 && Number.isFinite(tip.due))
  flow.advance(tip.due - 0.00001)
  assert.equal(flow.falling.length, 0)
  flow.advance(tip.due)
  const d = flow.falling[0]
  assert.ok(d.lands > d.released)
  const mid = dropY(d, (d.released + d.lands) * 0.5)
  const end = dropY(d, d.lands)
  assert.ok(d.y > mid && mid - end > d.y - mid)
  assert.ok(Math.abs(end - d.radius - floorY) < 1e-7)
  flow.advance(d.lands - 0.00001)
  assert.equal(tip.pool.volume, 0)
  flow.advance(d.lands)
  assert.equal(flow.falling.length, 0)
  assert.ok(tip.pool.radius(d.lands + 0.15) > tip.pool.radius(d.lands))
  assert.ok(Math.abs(tip.volume + tip.pool.volume - 0.002) < 1e-9)
})

test('連続した滴を含めて全量を保存し、低フレームレートでも同じ場所に落ちる', () => {
  const dots = pour(12, 0.62, 1.27, 1.58)
  const film = new SauceFilm(0.93, 4)
  film.update(dots, 0, 0)
  const first = liquid(film).total
  let airborne = false,
    landings = 0,
    prev = 0
  for (let i = 1; i <= 240; i++) {
    film.update(dots, 0, i / 60)
    const state = liquid(film)
    if (state.air > 0) airborne = true
    if (state.boat > prev) landings++
    prev = state.boat
    assert.ok(Math.abs(1 - state.total / first) < 1e-5)
  }
  assert.ok(airborne && landings >= 2)
  const skipped = new SauceFilm(0.93, 4)
  skipped.update(dots, 0, 4)
  assert.deepEqual(skipped.runoff.outlets, film.runoff.outlets)
  assert.deepEqual(skipped.depth, film.depth)
})

test('取り消すと落下中の滴と着地済みの跡が両方消える', () => {
  const film = new SauceFilm(0.93, 4)
  const dots = pour(15, 0.69, 1.31, 1.58)
  let t = 0
  for (; t < 4; t += 0.02) {
    film.update(dots, 0, t)
    if (film.runoff.falling.length && liquid(film).boat > 0) break
  }
  assert.ok(t < 4)
  film.update([], 0, t + 0.01)
  film.update([], 0, 8)
  assert.equal(liquid(film).total, 0)
  assert.equal(film.runoff.outlets.length, 0)
  assert.equal(film.runoff.falling.length, 0)
})

test('角度の継ぎ目で滴が集まり、木の縁からはみ出さずに広がる', () => {
  const flow = new Runoff(() => ({ x: 4.1, y: 0.16, z: 2.01 }))
  for (const a of [-0.02, 0.02]) flow.feed(Math.cos(a), Math.sin(a), -0.18, 0.0011, 0.31, 0)
  assert.equal(flow.outlets.length, 1)
  flow.advance(2)
  const area = footprint(flow.outlets[0], 2)
  assert.ok(area.rx > 0.1 && area.rz > 0.1)
  assert.ok(area.x + area.rx <= 4.18 && area.z + area.rz <= 2.09)
})
