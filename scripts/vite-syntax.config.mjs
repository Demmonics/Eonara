import { createReadStream, existsSync, realpathSync, readFileSync, statSync } from 'node:fs'
import { resolve, extname, sep } from 'node:path'

// One server, immutable built baseline and candidate; no second Vite watcher.
const builds = {'/__baseline/':resolve('artifacts/syntax-cinematic/baseline-dist'),
  '/__entry_checkpoint/':resolve('artifacts/syntax-cinematic/entry-checkpoint/dist'),
  '/__candidate_build/':resolve('dist'),
  '/__writing_before/':resolve('artifacts/syntax-cinematic/writing-before-dist')}
const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json',
  '.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'}
export default {
  cacheDir:'artifacts/syntax-cinematic/vite-cache',
  optimizeDeps:{entries:['index.html'],include:['three','yaml'],noDiscovery:true},
  server:{host:'127.0.0.1',port:1478,strictPort:true,watch:{ignored:['**/artifacts/**']},
    fs:{allow:[process.cwd(),realpathSync('node_modules')]}},
  plugins:[{name:'syntax-immutable-baseline',configureServer(server){
    server.middlewares.use((req,res,next)=>{
      const url=new URL(req.url,'http://127.0.0.1')
      const prefix=Object.keys(builds).find(p=>url.pathname.startsWith(p))
      if(!prefix)return next()
      const baseline=builds[prefix]
      const suffix=decodeURIComponent(url.pathname.slice(prefix.length))||'index.html'
      const file=resolve(baseline,suffix)
      if(!file.startsWith(baseline+sep)||!existsSync(file)||!statSync(file).isFile()){
        res.statusCode=404;res.end('Baseline asset unavailable');return
      }
      res.setHeader('Content-Type',mime[extname(file)]||'application/octet-stream')
      res.setHeader('Cache-Control','no-store')
      if(['.html','.css','.js'].includes(extname(file)))res.end(readFileSync(file,'utf8').replaceAll('/assets/',prefix+'assets/'))
      else createReadStream(file).pipe(res)
    })
  }}],
}
