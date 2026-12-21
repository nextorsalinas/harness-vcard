import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)

function localApiPlugin() {
  return {
    name: 'local-api-plugin',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !req.url.startsWith('/api/')) return next()

        // Solo en desarrollo local: sesión automática, sin pedir contraseña.
        if (!process.env.ARNES_ACCESS_PASSWORD) process.env.ARNES_ACCESS_PASSWORD = 'local-dev'
        const { signToken } = require('./api/_auth.js')
        req.headers.authorization =
          'Bearer ' + signToken({ sub: 'arnes-dev', role: 'admin', exp: Date.now() + 3600 * 1000 })

        const route = req.url.split('?')[0]
        let handler
        if (route === '/api/chat') handler = require('./api/chat.js')
        else if (route === '/api/mcp') handler = require('./api/mcp.js')
        else if (route === '/api/auth') handler = require('./api/auth.js')
        else if (route === '/api/sandbox') handler = require('./api/sandbox.js')
        else if (route === '/api/notebook-ai') handler = require('./api/notebook-ai.js')
        else if (route === '/api/tts') handler = require('./api/tts.js')
        else if (route === '/api/video-script') handler = require('./api/video-script.js')
        else return next()

        if (req.method === 'POST') {
          let raw = ''
          req.on('data', (chunk) => { raw += chunk })
          req.on('end', async () => {
            try {
              req.body = raw ? JSON.parse(raw) : {}
            } catch {
              req.body = {}
            }
            res.status = (code) => {
              res.statusCode = code
              return res
            }
            res.json = (data) => {
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify(data))
            }
            await handler(req, res)
          })
          return
        }

        res.status = (code) => {
          res.statusCode = code
          return res
        }
        res.json = (data) => {
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(data))
        }
        await handler(req, res)
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), localApiPlugin()],
  server: {
    historyApiFallback: true,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: undefined,
      },
    },
  },
})
