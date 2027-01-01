import { defineConfig, loadEnv } from 'vite'

// Link unfurlers read the initial HTML, before the game starts. Only declare
// a canonical URL when we know the public site, never the local preview host.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), [
    'SITE_URL',
    'VERCEL_PROJECT_PRODUCTION_URL',
    'CF_PAGES_URL',
    'NETLIFY',
    'URL',
  ])
  const site =
    env.SITE_URL ||
    (env.VERCEL_PROJECT_PRODUCTION_URL && 'https://' + env.VERCEL_PROJECT_PRODUCTION_URL) ||
    (env.NETLIFY && env.URL) ||
    env.CF_PAGES_URL
  if (!site) return {}
  const page = new URL(site)
  if (!['https:', 'http:'].includes(page.protocol) || page.username || page.password)
    throw new Error('SITE_URL に公開サイトの URL を指定してください。')
  page.hash = page.search = ''
  return {
    plugins: [
      {
        name: 'takoyaki-share-url',
        transformIndexHtml(html) {
          return {
            html: html.replaceAll('content="/og-image.jpg"', 'content="' + page.origin + '/og-image.jpg"'),
            tags: [
              { tag: 'link', attrs: { rel: 'canonical', href: page.href }, injectTo: 'head' },
              { tag: 'meta', attrs: { property: 'og:url', content: page.href }, injectTo: 'head' },
            ],
          }
        },
      },
    ],
  }
})
