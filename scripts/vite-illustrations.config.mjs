import { realpathSync } from 'node:fs'
// Isolate dependency optimization and allow only the shared installed dependency
// directory (not the entire parent repository) when worktrees use junctions.
export default {
  cacheDir: 'artifacts/illustrations-vite-cache',
  optimizeDeps: { entries: ['index.html'], include: ['three', 'yaml'], noDiscovery: true },
  server: { fs: { allow: [process.cwd(), realpathSync('node_modules')] } },
}
