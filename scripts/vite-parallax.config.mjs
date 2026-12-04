import { realpathSync } from 'node:fs'

// Dev-only Vite config for Parallax optical tuning workbench + main studio review.
export default {
  cacheDir: 'artifacts/parallax-vite-cache',
  optimizeDeps: {
    entries: ['index.html', 'playground-parallax.html'],
    include: ['three', 'yaml'],
    noDiscovery: true,
  },
  server: {
    fs: {
      allow: [process.cwd(), realpathSync('node_modules')],
    },
  },
}
