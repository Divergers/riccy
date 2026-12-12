import { defineConfig, type Plugin } from 'vitest/config'
import react from '@vitejs/plugin-react'

/*
 * Solo per `npm run dev`: il browser non può leggere pagine di altri siti (CORS), quindi
 * l'import dal web passa da qui. Nell'APK si usa il client HTTP nativo e questo non esiste.
 */
function devProxy(): Plugin {
  return {
    name: 'riccy-dev-proxy',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__proxy', async (req, res) => {
        try {
          const target = new URL(req.url ?? '', 'http://localhost').searchParams.get('url') ?? ''
          const url = new URL(target)
          if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('bad url')
          const response = await fetch(url, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
              'Accept-Language': 'it-IT,it;q=0.9,en;q=0.7',
            },
            redirect: 'follow',
          })
          res.statusCode = response.status
          res.setHeader('content-type', response.headers.get('content-type') ?? 'application/octet-stream')
          res.setHeader('x-final-url', response.url)
          res.end(Buffer.from(await response.arrayBuffer()))
        } catch {
          res.statusCode = 502
          res.end('')
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), devProxy()],
  server: { host: '127.0.0.1', port: 5175 },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
