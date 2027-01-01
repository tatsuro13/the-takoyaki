import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { mkdir } from 'node:fs/promises'

const engine = process.env.BROWSER === 'webkit' ? 'webkit' : 'chrome'
const browser =
  engine === 'chrome'
    ? await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] })
    : await webkit.launch()
const url = process.env.BASE_URL || 'http://127.0.0.1:8310'
const errors = []
const out = 'test-results/' + engine
await mkdir(out, { recursive: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const $ = (s) => page.locator(s)
const press = (k) => page.keyboard.press(String(k))
const click = (x, y) => page.mouse.click(x, y)
// Project 24 physical locations at 1440 × 900 without querying game state.
const pt = (i, dx = 0, dz = 0) => {
  const x = ((i % 6) - 2.5) * 2.29 + dx,
    z = (Math.floor(i / 6) - 1.5) * 2.29 + dz
  const f = 900 / 13.52 / (1 - (z * Math.sqrt(1 - 0.704 ** 2)) / 29.6)
  return [720 + x * f, 900 * 0.486 + z * f * 0.704]
}
const hold = async (i, ms, dx = 0, dz = 0) => {
  await page.mouse.move(...pt(i, dx, dz))
  await page.mouse.down()
  await page.waitForTimeout(ms)
  await page.mouse.up()
}
const roll = async (i, capture = false) => {
  await page.mouse.move(...pt(i, 0.81, 0))
  await page.mouse.down()
  for (let j = 1; j <= 5; j++) {
    await page.mouse.move(...pt(i, 0.81 * Math.cos((j * Math.PI) / 10), 0.81 * Math.sin((j * Math.PI) / 10)))
    if (capture && j === 3) {
      await page.waitForTimeout(225)
      assert.ok(await $('#look').isHidden())
      assert.ok(await $('#target.contact.held').isVisible())
      assert.ok(await $('#brace.held').isVisible())
      const marker = await $('#target').boundingBox()
      const [x, y] = pt(i, 0.81 * Math.cos((3 * Math.PI) / 10), 0.81 * Math.sin((3 * Math.PI) / 10))
      assert.ok(Math.hypot(marker.x + marker.width * 0.5 - x, marker.y + marker.height * 0.5 - y) < 1)
      await page.screenshot({ path: out + '/peel.jpg', quality: 94 })
    }
  }
  await page.mouse.up()
}
const snap = async (name) => {
  await page.mouse.move(33, 787)
  await page.waitForTimeout(300)
  console.log(name, await $('time').innerText(), await $('#hint').textContent())
  await page.screenshot({ path: out + '/' + name + '.jpg', quality: 94 })
}
const seconds = async () => {
  const [m, s] = (await $('time').textContent()).split(':')
  return Number(m) * 60 + Number(s)
}
const wait = async (target) => {
  await page.keyboard.down('Space')
  const start = Date.now()
  try {
    while ((await seconds()) < target) {
      if (Date.now() - start > 75000) throw Error('fast forward did not work')
      await page.waitForTimeout(90)
    }
  } finally {
    await page.keyboard.up('Space')
  }
}
const drag = async (x, y, tx, ty, steps = 6) => {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(tx, ty, { steps })
  await page.mouse.up()
}
page.on('pageerror', (e) => {
  console.error(e)
  errors.push(e.message)
})
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') {
    console.log(m.text().slice(0, 420))
    if (m.type() === 'error') errors.push(m.text())
  }
})
try {
  await page.goto(url)
  await page.waitForSelector('#play:enabled', { timeout: 20000 })
  await page.evaluate(() => document.fonts.ready)
  const backend = await $('body').getAttribute('data-renderer')
  console.log(engine, backend)
  assert.ok(backend)
  if (engine === 'chrome') assert.equal(backend, 'WebGPU')
  await snap('start')
  await $('#how').click()
  await press('Escape')
  await $('#play').click()
  await snap('ready')
  const batch = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
  for (const i of [0, 6, 12, 18]) await drag(...pt(i, -0.54), ...pt(i + 5, 0.6), 16)
  await snap('oiled')
  await $('#supplies [data-tool=batter]').click()
  await click(...pt(23))
  await page.waitForTimeout(240)
  await page.mouse.move(...pt(23))
  await page.waitForTimeout(120)
  if (await $('#look').isVisible()) assert.match(await $('#look').textContent(), /少量/)
  for (const i of batch) await hold(i, 925)
  await hold(7, 1040, 0.5, 0.36)
  await hold(13, 1320)
  await hold(17, 800, 1.25, 0)
  await snap('filled')
  await press(9)
  await drag(...pt(17, 1.45, -1), ...pt(17, 1.49, 1.2), 12)
  await press(3)
  await click(...pt(6))
  await click(...pt(12, 1.11, 1.09))
  await snap('early')
  await press('Escape')
  await page.waitForTimeout(250)
  assert.ok(await $('#modal').isVisible())
  const before = await seconds()
  await page.waitForTimeout(1100)
  assert.equal(await seconds(), before)
  await $('#resume').click()
  await wait(40)
  for (const i of batch) await click(...pt(i, 0.22))
  for (const tool of [4, 5, 6]) {
    await press(tool)
    for (const i of [0, 6]) await drag(...pt(i, -0.25), ...pt(i + 5, 0.4), 24)
  }
  await snap('filling')
  await press(7)
  await wait(90)
  await snap('bubbles')
  await wait(161)
  await snap('skin')
  await page.mouse.move(...pt(8))
  assert.ok(await $('#target').isHidden())
  await page.mouse.move(...pt(8, 0.8))
  assert.ok(await $('#target.contact').isVisible())
  assert.equal(await $('#paired').getAttribute('aria-pressed'), 'true')
  const brace = await $('#brace').boundingBox()
  assert.ok(brace && brace.x + brace.width / 2 < pt(8, -0.48)[0])
  await $('#solo').click()
  await page.mouse.move(...pt(8, 0.8))
  assert.ok(await $('#target.contact').isVisible())
  assert.ok(await $('#brace').isHidden())
  await $('#paired').click()
  const support = pt(8, -0.77, 0.12)
  await page.mouse.click(...support, { button: 'right' })
  assert.ok(await $('#unpin').isVisible())
  await $('#unpin').click()
  await page.keyboard.down('Shift')
  await click(...support)
  await page.keyboard.up('Shift')
  await page.mouse.move(...pt(8, 0.8))
  await page.mouse.down()
  const pinned = await $('#brace.pinned.held').boundingBox()
  assert.ok(
    pinned &&
      Math.hypot(pinned.x + pinned.width / 2 - support[0], pinned.y + pinned.height / 2 - support[1]) < 1
  )
  await page.mouse.up()
  assert.ok(await $('#brace.pinned').isHidden())
  await page.mouse.move(...pt(8, 1.14))
  assert.ok(await $('#target').isHidden())
  // Slide in from just outside the opening without turning the shell.
  await page.mouse.down()
  await page.mouse.move(...pt(8, 0.93), { steps: 5 })
  assert.ok(await $('#target.contact.held').isVisible())
  await page.mouse.up()
  await drag(...pt(7, 1.14, -1.1), ...pt(13, 1.14, 1.1), 18)
  await drag(...pt(6, 0, 1.14), ...pt(9, 0, 1.14), 18)
  await snap('cut')
  // Even two clicks cannot rotate a ball or unlock a transfer.
  await click(...pt(0, 0.7))
  await click(...pt(0, 0.7))
  await press(8)
  await drag(...pt(0), 1366, 209)
  assert.equal(await $('#finish').isVisible(), false)
  await press(7)
  for (const i of batch) await roll(i, i === 8)
  await snap('first')
  await page.mouse.move(...pt(8))
  await $('#look').waitFor({ state: 'visible', timeout: 3000 })
  const label = await $('#look').boundingBox()
  assert.ok(label.height < 50 && label.y + label.height < pt(8, 0, -0.97)[1])
  for (const t of [211, 256]) {
    await wait(t)
    for (const i of batch) await roll(i)
  }
  // Shift from peeling to single flicks, then catch six rims with one
  // continuous drag. Deliberately skip several wells between pointer events.
  await wait(300)
  for (const i of batch) await drag(...pt(i, -0.79, -0.1), ...pt(i, -0.45, -0.1), 3)
  await wait(346)
  await page.mouse.move(...pt(0, -0.78, -0.14))
  assert.ok(await $('#target.contact.round').isVisible())
  await page.mouse.down()
  for (const i of [1, 4, 5]) {
    await page.mouse.move(...pt(i, -0.73, -0.14))
    assert.ok(await $('#target.round.held').isVisible())
    assert.ok(await $('#brace.held').isVisible())
  }
  await page.screenshot({ path: out + '/sweep.jpg', quality: 94 })
  await page.mouse.move(...pt(5, 0.14, -0.14))
  await page.mouse.up()
  await drag(...pt(9, 0.79, -0.22), ...pt(6, -0.2, -0.22), 18)
  await snap('done')
  // Keep both picks equipped. A cancelled transfer must leave the
  // original portion in its well and the neighbouring portion untouched.
  const boat = await $('#boat').boundingBox()
  const dest = [boat.x + boat.width / 2, boat.y + boat.height / 2]
  await page.mouse.move(...pt(0))
  assert.ok(await $('#target.pinch').isVisible())
  await page.mouse.down()
  assert.ok(await $('#boat.ready').isVisible())
  await page.mouse.move(...pt(1), { steps: 5 })
  await page.mouse.up()
  assert.equal(await $('#finish').isVisible(), false)
  for (const i of batch) {
    if (i === 2) await press(8)
    if (i === 3) await press(7)
    await page.mouse.move(...pt(i, i === 1 ? -0.76 : 0))
    await page.mouse.down()
    await $('#boat.ready').waitFor({ state: 'visible', timeout: 1800 })
    if (i === 0) {
      await page.mouse.move(790, 355, { steps: 14 })
      await page.screenshot({ path: out + '/carry.jpg', quality: 94 })
    }
    await page.mouse.move(...dest, { steps: 6 })
    assert.ok(await $('#boat.over').isVisible())
    await page.mouse.up()
    if (i !== 2) assert.equal(await $('#tools [data-tool=pick]').getAttribute('aria-pressed'), 'true')
    assert.equal(await $('#boat span').innerText(), '舟皿 ' + (i + 1) + '個')
  }
  await press(2)
  await hold(0, 640)
  await snap('refill')
  await $('#finish').click()
  await snap('tray')
  assert.equal(await $('body').getAttribute('data-stage'), 'finish')
  await press(2)
  assert.equal(await $('#tips').innerText(), '3本口')
  await $('#tips').click()
  assert.equal(await $('#tips').innerText(), '1本口')
  await drag(355, 332, 1050, 337, 9)
  assert.equal(await $('#undo').isEnabled(), true)
  await press('Control+z')
  assert.equal(await $('#undo').isEnabled(), false)
  await $('#tips').click()
  await $('#straight').click()
  assert.equal(await $('#straight').getAttribute('aria-pressed'), 'true')
  await drag(381, 320, 924, 383, 6)
  await $('#undo').click()
  assert.equal(await $('#undo').isEnabled(), false)
  await $('#straight').click()
  for (const tool of [1, 2, 3, 4]) {
    await press(tool)
    for (const y of [305, 347, 472, 517]) await drag(345, y, 1095, y + 34, 27)
    if (tool <= 2) await snap(tool === 1 ? 'sauce' : 'mayo')
  }
  await snap('topping')
  await $('#serve').click()
  await snap('score')
  console.log(await $('#score').innerText())
  assert.equal(await $('body').getAttribute('data-stage'), 'result')
  await $('#cut').click()
  await snap('cross')
  await press('ArrowRight')
  await press('Escape')
  await $('#again').click()
  assert.equal(await $('body').getAttribute('data-stage'), 'finish')
  assert.ok(await $('#undo').isDisabled())
  await snap('boat2')
  await $('#serve').click()
  await $('#again').click()
  await snap('resume')
  assert.equal(await $('body').getAttribute('data-stage'), 'cook')
  assert.equal(await $('#baked').textContent(), '提供済み 10個')
  assert.ok((await seconds()) >= 346)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
