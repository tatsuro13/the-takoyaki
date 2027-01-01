// Package the compiled game as a local, single-file edition with its licenses.
import { readFile, writeFile } from 'node:fs/promises'
import { strict as assert } from 'node:assert'

async function build() {
  const read = (name) => readFile(new URL('../dist/' + name, import.meta.url), 'utf8')
  let html = await read('index.html')
  const js = html.match(/<script [^>]*src="\/(assets\/[^"]+\.js)"[^>]*><\/script>/)
  const style = html.match(/<link rel="stylesheet" [^>]*href="\/(assets\/[^"]+\.css)"[^>]*>/)
  assert.ok(js && style, 'Expected one JavaScript entry point and a stylesheet')
  const code = (await read(js[1])).replace(/<\/script/gi, '<\\/script')
  const css = (await read(style[1])).replaceAll('url(/kitchen.webp)', 'var(--counter-photo)')
  html = html
    // A local file needs just the inline SVG icon. Social previews belong to the hosted edition.
    .replace(/^\s*<link rel="(?:preload|manifest|apple-touch-icon|canonical)"[^>]*>/gm, '')
    .replace(/^\s*<link rel="icon"(?![^>]*favicon\.svg)[^>]*>/gm, '')
    .replace(/^\s*<meta (?:property="og:|name="twitter:)[^>]*>/gm, '')
    .replace(js[0], () => '<script type="module">' + code + '</script>')
    .replace(style[0], () => '<style>:root{--counter-photo:url(/kitchen.webp)}' + css + '</style>')
  const licenses = await Promise.all(['Three-LICENSE.txt', 'Yuji-LICENSE.txt'].map(read))
  html = html.replace('</body>', () => '<!--\n' + licenses.join('\n') + '\n-->\n</body>')
  for (const [path, mime] of Object.entries({
    'kitchen.webp': 'image/webp',
    'crust.webp': 'image/webp',
    'center.webp': 'image/webp',
    'wordmark.svg': 'image/svg+xml',
    'favicon.svg': 'image/svg+xml',
    'dialog.woff2': 'font/woff2',
    'octopus.svg': 'image/svg+xml',
  })) {
    const bytes = await readFile(new URL('../dist/' + path, import.meta.url))
    assert.ok(html.includes('/' + path), 'Asset missing: ' + path)
    html = html.replaceAll('/' + path, () => 'data:' + mime + ';base64,' + bytes.toString('base64'))
  }
  await writeFile(new URL('../takoyaki.html', import.meta.url), html)
  console.log('takoyaki.html  ' + (Buffer.byteLength(html) / 1e6).toFixed(2) + ' MB')
}
await build()
