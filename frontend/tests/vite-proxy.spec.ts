import { expect, test } from '@playwright/test'
import { createServer } from 'vite'
import config from '../vite.config'

test('the development proxy preserves browser origin on an analyst request', async ({ page, baseURL }) => {
  const apiProxy = config.server?.proxy?.['/api']
  if (!apiProxy || !baseURL) throw new Error('The API proxy and test backend must be configured.')
  const options = typeof apiProxy === 'string' ? { changeOrigin: true } : apiProxy
  let forwarded: { origin: string; host: string } | undefined
  const server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true },
    server: {
      host: '127.0.0.1', port: 0, watch: null, hmr: false,
      proxy: { '/api': { ...options, target: baseURL, configure: (proxy, settings) => {
        options.configure?.(proxy, settings)
        proxy.on('proxyReq', (outgoing, incoming) => {
          if (incoming.method === 'POST') {
            forwarded = { origin: String(outgoing.getHeader('origin')), host: String(outgoing.getHeader('host')) }
          }
        })
      } } },
    },
  })

  try {
    await server.listen()
    const address = server.resolvedUrls?.local[0]
    if (!address) throw new Error('The development proxy did not start.')
    const { origin, host } = new URL(address)
    await page.goto(origin + '/api/health')
    const response = await page.evaluate(async () => {
      const reply = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Why are first appointments taking so long?' }),
      })
      return { status: reply.status, intent: (await reply.json()).intent }
    })

    expect(forwarded).toEqual({ origin, host })
    expect(response).toEqual({ status: 200, intent: 'investigate' })
  } finally {
    await server.close()
  }
})
