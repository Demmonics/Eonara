import { realpathSync } from 'node:fs'

export default {
  cacheDir: 'artifacts/echoes-vite-cache',
  optimizeDeps: { entries: ['playground-echoes.html'], include: ['three'], noDiscovery: true },
  server: { fs: { allow: [process.cwd(), realpathSync('node_modules')] } },
}
