import { readFile, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const asset = (name) => new URL('../public/' + name, import.meta.url)
const files = new Map()

// ICO directory followed by one transparent PNG per native size.
function ico(images) {
  const header = Buffer.alloc(6 + images.length * 16)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  let offset = header.length
  for (const [i, { size, png }] of images.entries()) {
    const start = 6 + i * 16
    header[start] = header[start + 1] = size
    header.writeUInt16LE(1, start + 4)
    header.writeUInt16LE(32, start + 6)
    header.writeUInt32LE(png.length, start + 8)
    header.writeUInt32LE(offset, start + 12)
    offset += png.length
  }
  return Buffer.concat([header, ...images.map(({ png }) => png)])
}

async function icons(page) {
  const small = []
  for (const [size, name, percent] of [
    [16],
    [32, 'favicon-32x32.png'],
    [48],
    [180, 'apple-touch-icon.png', 85],
    [192, 'icon-192.png', 85],
    [512, 'icon-512.png', 85],
    [512, 'icon-maskable-512.png', 70],
  ]) {
    const source = await readFile(asset(percent ? 'octopus.svg' : 'favicon.svg'))
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(
      '<body style="margin:0;display:grid;place-items:center;height:100vh;background:' +
        (percent ? '#271912' : 'transparent') +
        '"><img style="width:' +
        (percent || 100) +
        'vw" src="data:image/svg+xml;base64,' +
        source.toString('base64') +
        '">'
    )
    await page.evaluate(() => document.images[0].decode())
    const png = await page.screenshot({ type: 'png', omitBackground: !percent })
    if (name) files.set(name, png)
    if (!percent) small.push({ size, png })
  }
  files.set('favicon.ico', ico(small))
}

async function card(page) {
  await page.setViewportSize({ width: 1200, height: 630 })
  // Render a single frame with the game's meshes, materials and pick positions.
  // The interactive game and its input loop stay out of the capture.
  await page.route('**/src/main.ts*', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: 'import "/src/style.css"' })
  )
  await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8310/')
  await page.addStyleTag({
    content: `
    header { inset: 35px 0 auto; justify-content: center; }
    h1 { font-size: 111px; }
    nav, #titlebar { display: none; }
    .shade {
      background: linear-gradient(#150700cc, #18060055 25%, transparent 57%),
        radial-gradient(ellipse at 50% 57%, transparent 32%, #1308006b 83%, #150600bd);
    }
  `,
  })
  await page.evaluate(async () => {
    const { KitchenView } = await import('/src/scene.ts')
    const { showcase } = await import('/src/simulation.ts')
    const { PickDrag } = await import('/src/pick.ts')
    const canvas = document.querySelector('#scene')
    const view = new KitchenView(canvas)
    await view.init()
    view.camera.zoom = 1.44
    view.camera.setViewOffset(1200, 630, 0, -103, 1200, 630)
    const pan = showcase(),
      picks = new PickDrag()
    if (!pan.lift(14)) throw new Error('Failed to pick up takoyaki')
    picks.carrying = { id: 14, x: 1, z: 0 }
    const pointer = { show: true, down: true, x: 600, y: 425, dx: 0, dy: 0, liftTime: 0.4, dock: 0 }
    view.draw({ pan, picks, pointer, tool: 'pick', stage: 'cook', slice: -1, reduce: true }, 1 / 60)
    // Focus on the held ball. Keep the griddle on a softer, darker focal plane.
    const foreground = [view.food[pan.carried].root, view.utensils.group, view.utensils.second]
    for (const object of foreground) object.visible = false
    view.renderer.render(view.scene, view.camera)
    const iron = document.createElement('canvas')
    iron.width = canvas.width
    iron.height = canvas.height
    iron.getContext('2d').drawImage(canvas, 0, 0)
    iron.style.filter = 'blur(3px) brightness(0.74)'
    canvas.before(iron)
    for (const object of view.scene.children) object.visible = object.isLight || foreground.includes(object)
    view.camera.zoom = 1.96
    view.camera.setViewOffset(1200, 630, 0, -82, 1200, 630)
    canvas.style.filter = 'brightness(1.09) saturate(1.06) drop-shadow(0 14px 17px #271005a6)'
    view.renderer.render(view.scene, view.camera)
    await Promise.all([...document.images].map((img) => img.decode()))
  })
  files.set('og-image.jpg', await page.screenshot({ type: 'jpeg', quality: 92 }))
}

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] })
try {
  const page = await browser.newPage()
  await icons(page)
  await card(page)
} finally {
  await browser.close()
}
for (const [name, bytes] of files) await writeFile(asset(name), bytes)
