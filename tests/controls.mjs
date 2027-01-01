import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] })
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
try {
  const url = process.env.BASE_URL || 'http://127.0.0.1:8310'
  await p.goto(url)
  await p.waitForSelector('#play:enabled')
  const $ = (s) => p.locator(s)
  assert.match(await p.title(), /^THE TAKOYAKI/)
  assert.equal(await p.getByRole('heading', { level: 1, name: 'THE TAKOYAKI', exact: true }).count(), 1)
  await p.evaluate(() => Promise.all([...document.querySelectorAll('h1 img')].map((img) => img.decode())))
  if (!url.startsWith('file:')) {
    const meta = (name) =>
      $('meta[property="' + name + '"],meta[name="' + name + '"]').getAttribute('content')
    assert.equal(await meta('og:title'), await p.title())
    assert.equal(await meta('twitter:title'), await p.title())
    assert.equal(await meta('twitter:image'), await meta('og:image'))
    const sizes = await p.evaluate(async () => {
      const readSize = async (url) => {
        const image = new Image()
        image.src = new URL(url, location.href).pathname
        await image.decode()
        return [image.naturalWidth, image.naturalHeight]
      }
      const manifest = await (await fetch(document.querySelector('link[rel="manifest"]').href)).json()
      return Promise.all([
        readSize(document.querySelector('meta[property="og:image"]').content),
        readSize(document.querySelector('link[rel="apple-touch-icon"]').href),
        ...manifest.icons.map((icon) => readSize(icon.src)),
      ])
    })
    assert.deepEqual(sizes, [
      [1200, 630],
      [180, 180],
      [192, 192],
      [512, 512],
      [512, 512],
    ])
  }
  await $('#sound').click()
  assert.equal(await $('#sound').getAttribute('aria-label'), '音を出す')
  await $('#play').click()
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [1024, 768],
    [900, 690],
    [820, 1180],
    [768, 1024],
    [390, 844],
    [640, 360],
    [320, 640],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(190)
    const blocked = await p.evaluate(() =>
      [...document.querySelectorAll('button')].flatMap((b) => {
        const r = b.getBoundingClientRect()
        if (!r.width || !r.height) return []
        const x = r.left + r.width * 0.5,
          y = r.top + r.height * 0.5
        const hit = document.elementFromPoint(x, y)
        if (b.contains(hit)) return []
        return [[b.getAttribute('aria-label') || b.textContent, hit?.textContent.slice(0, 12)]]
      })
    )
    console.log(width, height, blocked)
    assert.equal(blocked.length, 0)
  }
  // Help must open above the fold on the smallest screen, even if the
  // button at the bottom of the instructions is outside the viewport.
  await $('#help').click()
  assert.equal(await $('#modal').evaluate((node) => node.scrollTop), 0)
  assert.match(await $('#modal').innerText(), /二重の輪/)
  await p.keyboard.press('Escape')
  await p.setViewportSize({ width: 1440, height: 900 })
  const pressure = $('#force')
  await pressure.focus()
  await p.keyboard.press('ArrowRight')
  assert.equal(await pressure.inputValue(), '56')
  await p.keyboard.press('ArrowLeft')
  assert.equal(await pressure.inputValue(), '55')
  await p.locator('[aria-label="強火"]').click()
  await p.keyboard.press('ArrowRight')
  await p.keyboard.press('Enter')
  await p.keyboard.press('2')
  await p.keyboard.down('Enter')
  await p.waitForTimeout(195)
  await p.keyboard.up('Enter')
  await p.keyboard.down('Space')
  await p.waitForTimeout(1300)
  assert.ok((await $('time').innerText()) > '00:02')
  await p.keyboard.up('Space')
  await p.keyboard.press('Escape')
  assert.ok(await $('#modal').isVisible())
  await $('#restart').click()
  await $('#confirm').click()
  assert.equal(await $('time').innerText(), '00:00')
  await p.mouse.move(590, 375)
  await p.mouse.down()
  await p.mouse.move(642, 410)
  await p.mouse.up()
  assert.doesNotMatch(await $('#remaining').innerText(), /12\.0/)
  await $('#refill').click()
  assert.match(await $('#remaining').innerText(), /12\.0/)
  await p.keyboard.press('2')
  await p.mouse.move(642, 410)
  await p.mouse.down()
  await p.waitForTimeout(740)
  await p.mouse.up()
  await p.mouse.move(590, 375)
  await p.waitForTimeout(300)
  assert.match(await $('#look').textContent(), /まだ生地/)
  // Headless tabs remain visible when another tab is opened. Drive the same
  // browser event explicitly without changing the game's clock or state.
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await p.waitForTimeout(300)
  assert.ok(await $('#modal').isVisible())
  console.log('OK')
} finally {
  await b.close()
}
