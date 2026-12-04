import { createReadStream,existsSync,readFileSync,realpathSync,statSync } from 'node:fs'
import { resolve,extname,sep,dirname } from 'node:path'
import { createRequire } from 'node:module'

// One canonical source server, retained donor builds and the current built app.
const identity=resolve('../syntax-cinematic/artifacts/syntax-cinematic/baseline-dist')
// Canonical has a pre-existing stale node_modules junction; use the same
// ancestor dependencies that npm/Node resolve, without modifying that junction.
const dependencies=realpathSync(resolve(dirname(createRequire(import.meta.url).resolve('three')),'../..'))
const builds={
  '/__recovery_75f/':resolve('artifacts/recovery-motion/75f-before'),
  '/__recovery_89f/':resolve('artifacts/recovery-motion/89f-source/dist'),
  '/__echoes_before/':resolve('artifacts/echoes-elastic/before'),
  '/__baseline/':identity,'/__identity/':identity,
  '/__syntax/':resolve('../syntax-cinematic/dist'),
  '/__parallax/':resolve('../parallax-optical/dist'),
  // This retained build predates recovered 3c746cc polish; label it accordingly.
  '/__echoes_prior/':resolve('../echoes-cinematic/dist'),
  '/__entry_checkpoint/':resolve('../syntax-cinematic/artifacts/syntax-cinematic/entry-checkpoint/dist'),
  '/__candidate_build/':resolve('dist'),
}
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json',
  '.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.mp4':'video/mp4'}
export default {
  cacheDir:'artifacts/cinematic-integration/vite-cache',
  optimizeDeps:{entries:['index.html','playground-echoes.html','playground-parallax.html'],
    include:['three','yaml'],noDiscovery:true},
  server:{host:'127.0.0.1',port:1478,strictPort:true,watch:{ignored:['**/artifacts/**']},
    fs:{allow:[process.cwd(),dependencies]}},
  plugins:[{name:'cinematic-donor-builds',configureServer(server){
    server.middlewares.use((req,res,next)=>{
      const url=new URL(req.url,'http://127.0.0.1')
      const prefix=Object.keys(builds).find(p=>url.pathname.startsWith(p))
      if(!prefix)return next()
      const root=builds[prefix]
      let suffix
      try{suffix=decodeURIComponent(url.pathname.slice(prefix.length))||'index.html'}
      catch{res.statusCode=400;res.end('Invalid path');return}
      const file=resolve(root,suffix)
      if(!file.startsWith(root+sep)||!existsSync(file)||!statSync(file).isFile()){
        res.statusCode=404;res.end('Retained build asset unavailable');return
      }
      res.setHeader('Content-Type',mime[extname(file)]||'application/octet-stream')
      res.setHeader('Cache-Control','no-store')
      if(['.html','.css','.js'].includes(extname(file)))res.end(readFileSync(file,'utf8').replaceAll('/assets/',prefix+'assets/'))
      else createReadStream(file).pipe(res)
    })
  }}],
}
